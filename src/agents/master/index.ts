/**
 * 主控Agent — 全局调度中心
 *
 * 负责：BullMQ任务调度、心跳监控、Agent管理、重试熔断、报表生成、优雅关闭
 * W6D1-W6D2 — 重构：统一BullMQ调度 + Redis持久化
 */
import { EventEmitter } from 'events';
import logger from '../../lib/logger';
import { sleep } from '../../lib/utils';
import { addJob, QUEUE_NAMES, TASK_PRIORITY, checkQueueHealth } from '../../lib/queues';
import { getRedisClient } from '../../lib/redis-client';
import { getCronScheduler } from './scheduler/cron-scheduler';
import { getPipelineOrchestrator } from './pipeline';

export type AgentId = 'cloudphone' | 'nurture' | 'publish' | 'risk' | 'script' | 'video' | 'qa' | 'outreach' | 'master';

export type AgentStatus = 'online' | 'offline' | 'degraded' | 'error';

export interface AgentHeartbeat {
  agentId: AgentId;
  status: AgentStatus;
  lastBeat: Date;
  uptime: number;
  errorCount: number;
  consecutiveErrors: number;
  lastError?: string;
  metadata?: Record<string, any>;
}

export interface MasterConfig {
  heartbeatIntervalMs?: number;
  agentTimeoutMs?: number;
  maxConsecutiveErrors?: number;
  circuitBreakerCooldownMs?: number;
  retryBaseMs?: number;
  maxRetries?: number;
  maxBrowserConcurrency?: number;
}

export interface TaskPriority {
  level: 0 | 1 | 2 | 3;
  label: string;
}

export interface MasterTask {
  id: string;
  agentId: AgentId;
  type: string;
  priority: TaskPriority;
  payload: Record<string, any>;
  status: 'pending' | 'running' | 'done' | 'failed' | 'circuit_open';
  retries: number;
  maxRetries: number;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
}

const DEFAULT_MASTER_CONFIG: Required<MasterConfig> = {
  heartbeatIntervalMs: 30000,
  agentTimeoutMs: 120000,
  maxConsecutiveErrors: 10,
  circuitBreakerCooldownMs: 600000,
  retryBaseMs: 1000,
  maxRetries: 5,
  maxBrowserConcurrency: 30,
};

const AGENT_QUEUE_MAP: Record<string, string> = {
  nurture: QUEUE_NAMES.NURTURE,
  publish: QUEUE_NAMES.PUBLISH,
  outreach: QUEUE_NAMES.OUTREACH,
  script: QUEUE_NAMES.SCRIPT,
  video: QUEUE_NAMES.VIDEO,
  risk: QUEUE_NAMES.RISK,
};

export class MasterAgent extends EventEmitter {
  private config: Required<MasterConfig>;
  private agents: Map<AgentId, AgentHeartbeat> = new Map();
  private circuitBreakers: Map<AgentId, boolean> = new Map();
  private cooldowns: Map<AgentId, number> = new Map();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private shuttingDown = false;

  static readonly PRIORITY: Record<string, TaskPriority> = {
    risk: { level: 0, label: 'P0-风控' },
    publish: { level: 1, label: 'P1-发布' },
    nurture: { level: 2, label: 'P2-养号' },
    script: { level: 2, label: 'P2-脚本' },
    video: { level: 2, label: 'P2-视频' },
    qa: { level: 2, label: 'P2-质检' },
    outreach: { level: 3, label: 'P3-引流' },
    cloudphone: { level: 1, label: 'P1-云手机' },
    master: { level: 0, label: 'P0-主控' },
  };

  constructor(config?: MasterConfig) {
    super();
    this.config = { ...DEFAULT_MASTER_CONFIG, ...config };
  }

  async start(): Promise<void> {
    this.running = true;
    logger.info('[Master] 主控Agent启动');

    const queueHealth = await checkQueueHealth();
    logger.info(`[Master] 队列状态: available=${queueHealth.available}, redis=${queueHealth.redisVersion}`);

    for (const agentId of this.getAllAgentIds()) {
      this.registerAgent(agentId);
    }

    this.heartbeatTimer = setInterval(
      () => this.heartbeatCheck(),
      this.config.heartbeatIntervalMs
    );

    getCronScheduler().start();

    this.emit('started');
    logger.info('[Master] 所有Agent注册完成，定时调度已启动');

    process.on('SIGTERM', () => this.gracefulShutdown());
    process.on('SIGINT', () => this.gracefulShutdown());
  }

  async gracefulShutdown(): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    logger.info('[Master] 开始优雅关闭...');

    getCronScheduler().stop();

    const timeout = setTimeout(() => {
      logger.warn('[Master] 优雅关闭超时，强制退出');
      process.exit(1);
    }, 30000);

    this.running = false;
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    await sleep(2000);

    clearTimeout(timeout);
    logger.info('[Master] 优雅关闭完成');
    this.emit('stopped');
    process.exit(0);
  }

  stop(): void {
    this.running = false;
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    getCronScheduler().stop();
    logger.info('[Master] 主控Agent已停止');
    this.emit('stopped');
  }

  registerAgent(agentId: AgentId): void {
    this.agents.set(agentId, {
      agentId,
      status: 'online',
      lastBeat: new Date(),
      uptime: 0,
      errorCount: 0,
      consecutiveErrors: 0,
    });
    this.circuitBreakers.set(agentId, false);
  }

  receiveHeartbeat(agentId: AgentId, status: AgentStatus = 'online', metadata?: Record<string, any>): void {
    const agent = this.agents.get(agentId);
    if (!agent) {
      this.registerAgent(agentId);
      return;
    }
    agent.status = status;
    agent.lastBeat = new Date();
    agent.uptime += this.config.heartbeatIntervalMs / 1000;
    agent.consecutiveErrors = 0;
    if (metadata) agent.metadata = metadata;
  }

  reportError(agentId: AgentId, error: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;

    agent.errorCount++;
    agent.consecutiveErrors++;
    agent.lastError = error;
    agent.status = 'degraded';

    if (agent.consecutiveErrors >= this.config.maxConsecutiveErrors) {
      this.circuitBreakers.set(agentId, true);
      this.cooldowns.set(agentId, Date.now() + this.config.circuitBreakerCooldownMs);
      logger.error(`[Master] 🔴 ${agentId} 触发熔断! 连续${agent.consecutiveErrors}次错误`);
      this.emit('circuit_break', { agentId, errors: agent.consecutiveErrors });
    }
  }

  async submitTask(
    agentId: AgentId,
    type: string,
    payload: Record<string, any>,
    maxRetries?: number
  ): Promise<string> {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const priority = MasterAgent.PRIORITY[agentId]?.level ?? 2;

    if (this.circuitBreakers.get(agentId)) {
      const cooldownUntil = this.cooldowns.get(agentId) || 0;
      if (Date.now() < cooldownUntil) {
        logger.warn(`[Master] ⚠️ ${agentId} 已熔断，任务${taskId}被拒绝`);
        return taskId;
      }
      this.circuitBreakers.set(agentId, false);
      logger.info(`[Master] ✅ ${agentId} 熔断已恢复`);
    }

    const queueName = AGENT_QUEUE_MAP[agentId];
    if (queueName) {
      await addJob(queueName, taskId, {
        taskId,
        agentId,
        type,
        payload,
        maxRetries: maxRetries || this.config.maxRetries,
      }, priority);
      logger.info(`[Master] 任务入队: ${taskId} → ${queueName} [P${priority}]`);
    } else {
      logger.warn(`[Master] 无对应队列: ${agentId}`);
    }

    return taskId;
  }

  getAgentStatus(agentId: AgentId): AgentHeartbeat | undefined {
    return this.agents.get(agentId);
  }

  getAllAgentStatus(): AgentHeartbeat[] {
    return Array.from(this.agents.values());
  }

  getOnlineCount(): number {
    return Array.from(this.agents.values()).filter(
      (a) => a.status === 'online' || a.status === 'degraded'
    ).length;
  }

  isRunning(): boolean { return this.running; }

  private getAllAgentIds(): AgentId[] {
    return ['cloudphone', 'nurture', 'publish', 'risk', 'script', 'video', 'qa', 'outreach', 'master'];
  }

  private heartbeatCheck(): void {
    // Worker 存活性检查: 检查 BullMQ 队列是否活跃
    // 不依赖 Agent 心跳（8/9 Agent 是 Worker 函数，不发心跳）
    checkQueueHealth().then(qh => {
      const available = qh.available;
      for (const [agentId, agent] of this.agents) {
        // Master 永远在线
        if (agentId === 'master') { agent.status = 'online'; continue; }
        // 其他 Agent: 队列可用 = 在线，否则 = 离线
        if (available) {
          agent.status = agent.status === 'offline' ? 'online' : agent.status;
          agent.lastBeat = new Date();
        }
      }
    }).catch(() => {
      // 队列检测失败时不改变状态
    });
  }
}

let masterAgent: MasterAgent | null = null;

export function getMasterAgent(): MasterAgent {
  if (!masterAgent) masterAgent = new MasterAgent();
  return masterAgent;
}
