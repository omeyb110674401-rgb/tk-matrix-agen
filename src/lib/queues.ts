/**
 * BullMQ 任务队列封装
 * 定义所有Agent共用的队列
 * 
 * 兼容 Redis 3.x（版本 < 5.0 时自动降级为内存队列）
 */
import { Queue, Worker, Job } from 'bullmq';
import { getRedisClient, getRedisVersion } from './redis-client';
import * as fs from 'fs';
import * as path from 'path';
import logger from './logger';

// 队列名称常量
export const QUEUE_NAMES = {
  NURTURE: 'tk-nurture',       // 养号任务
  PUBLISH: 'tk-publish',       // 发布任务
  VERIFY: 'tk-verify',         // Tikhub 发布验证任务
  OUTREACH: 'tk-outreach',     // 引流任务
  SCRIPT: 'tk-script',         // 脚本生成任务
  VIDEO: 'tk-video',           // 视频生成任务
  RISK: 'tk-risk',             // 风控任务
  AVATAR: 'tk-avatar',         // 头像生成任务
} as const;

// 任务优先级 (数字越小优先级越高)
export const TASK_PRIORITY = {
  CRITICAL: 0,   // P0: 风控告警
  HIGH: 1,       // P1: 发布任务
  NORMAL: 2,     // P2: 养号
  LOW: 3,        // P3: 引流关注
} as const;

// 队列缓存
const queues = new Map<string, Queue>();
let bullMQAvailable: boolean | null = null; // null = not checked yet
let compatibilityCheck: Promise<boolean> | null = null;

/**
 * 检查 Redis/BullMQ 兼容性（幂等，只检查一次）
 */
async function ensureCompatibility(): Promise<boolean> {
  if (bullMQAvailable !== null) return bullMQAvailable;
  if (compatibilityCheck) return compatibilityCheck;

  compatibilityCheck = (async () => {
    try {
      const { major } = await getRedisVersion();
      bullMQAvailable = major >= 5;
      if (!bullMQAvailable) {
        logger.warn(`[Queue] Redis 3.x detected，BullMQ 队列降级为内存模式`);
      }
      return bullMQAvailable;
    } catch (err) {
      logger.error('[Queue] Failed to check Redis version:', (err as Error).message);
      bullMQAvailable = false;
      return false;
    }
  })();

  return compatibilityCheck;
}

/**
 * 内存队列（BullMQ 不可用时的 fallback）
 */
interface MemoryJob {
  id: string;
  name: string;
  data: Record<string, unknown>;
  priority: number;
  attemptsMade: number;
  opts: { attempts: number; backoff: { type: string; delay: number } };
}

const memoryQueues = new Map<string, MemoryJob[]>();
const memoryWorkers = new Map<string, Array<(job: MemoryJob) => Promise<unknown>>>();
const DISK_QUEUE_DIR = path.resolve(process.cwd(), 'data', 'disk-queue');

// 确保磁盘队列目录存在
if (!fs.existsSync(DISK_QUEUE_DIR)) {
  fs.mkdirSync(DISK_QUEUE_DIR, { recursive: true });
}

/** 将内存队列持久化到磁盘 */
function flushMemoryQueueToDisk(name: string): void {
  try {
    const jobs = memoryQueues.get(name) || [];
    if (jobs.length === 0) return;
    const filePath = path.join(DISK_QUEUE_DIR, `${name}.json`);
    fs.writeFileSync(filePath, JSON.stringify(jobs), 'utf-8');
  } catch (err: any) {
    logger.warn(`[Queue] 磁盘持久化失败: ${name}`, err.message);
  }
}

/** 从磁盘恢复内存队列 */
function restoreMemoryQueueFromDisk(name: string): MemoryJob[] {
  try {
    const filePath = path.join(DISK_QUEUE_DIR, `${name}.json`);
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf-8');
    const jobs = JSON.parse(raw) as MemoryJob[];
    fs.unlinkSync(filePath); // 恢复后删除磁盘文件
    logger.info(`[Queue] 从磁盘恢复 ${name}: ${jobs.length} 个任务`);
    return jobs;
  } catch {
    return [];
  }
}

function getMemoryQueue(name: string): MemoryJob[] {
  if (!memoryQueues.has(name)) {
    const restored = restoreMemoryQueueFromDisk(name);
    memoryQueues.set(name, restored);
    processMemoryQueue(name);
  }
  return memoryQueues.get(name)!;
}

async function processMemoryQueue(name: string) {
  const workers = memoryWorkers.get(name) || [];
  if (workers.length === 0) return;

  const jobs = memoryQueues.get(name) || [];
  // 按优先级排序: 数字越小越优先 (CRITICAL=0 > HIGH=1 > NORMAL=2 > LOW=3)
  jobs.sort((a, b) => a.priority - b.priority);
  while (jobs.length > 0) {
    const job = jobs.shift()!;
    for (const processor of workers) {
      try {
        await processor(job);
      } catch (err) {
        logger.error(`[Queue] Memory job failed: ${name}/${job.id}`, (err as Error).message);
      }
    }
  }
}

/**
 * 获取或创建队列（返回 null 表示使用内存模式）
 */
export async function getQueue(name: string): Promise<Queue | null> {
  const compatible = await ensureCompatibility();
  if (!compatible) {
    return null;
  }

  if (queues.has(name)) {
    return queues.get(name)!;
  }

  try {
    const queue = new Queue(name, {
      connection: getRedisClient(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: { age: 86400 },
        removeOnFail: { age: 604800 },
      },
    });
    queues.set(name, queue);
    return queue;
  } catch (err) {
    logger.error(`[Queue] Failed to create queue: ${name}`, (err as Error).message);
    bullMQAvailable = false;
    return null;
  }
}

/**
 * 同步版本（不保证可用，仅用于已知 BullMQ 可用的场景）
 */
export function getQueueSync(name: string): Queue | null {
  if (bullMQAvailable === false) return null;
  if (queues.has(name)) return queues.get(name)!;
  return null;
}

/**
 * 添加任务到队列
 */
export async function addJob(
  queueName: string,
  jobId: string,
  data: Record<string, unknown>,
  priority: number = TASK_PRIORITY.NORMAL,
  opts?: { delay?: number; timeout?: number }
): Promise<Job | MemoryJob> {
  // H-8: 养号Job超时 — 防止跨时段运行
  const isNurture = queueName === QUEUE_NAMES.NURTURE && data?.action === 'nurture_batch';
  const jobOpts: Record<string, unknown> = { priority };
  if (isNurture) {
    // 养号任务最多跑45分钟，超时自动失败
    (jobOpts as any).timeout = 45 * 60 * 1000;
  }
  // 延迟执行支持 (Tikhub 验证等场景)
  if (opts?.delay) {
    (jobOpts as any).delay = opts.delay;
  }
  if (opts?.timeout) {
    (jobOpts as any).timeout = opts.timeout;
  }

  const queue = await getQueue(queueName);
  if (!queue) {
    // 内存队列 fallback
    const job: MemoryJob = {
      id: jobId || `${queueName}-auto-${Date.now()}`,
      name: queueName,
      data,
      priority,
      attemptsMade: 0,
      opts: { attempts: isNurture ? 1 : 5, backoff: { type: 'exponential', delay: 1000 } },
    };
    getMemoryQueue(queueName).push(job);
    logger.info(`[Queue] Memory job added: ${queueName}/${job.id}`);
    processMemoryQueue(queueName);
    return job;
  }

  const finalJobId = jobId || `${queueName}-auto-${Date.now()}`;
  return queue.add(finalJobId, data, jobOpts as any);
}

/**
 * 创建Worker
 */
export async function createWorker(
  queueName: string,
  processor: (job: Job) => Promise<unknown>,
  concurrency: number = 1
): Promise<Worker | null> {
  const compatible = await ensureCompatibility();
  if (!compatible) {
    logger.info(`[Queue] Memory worker registered for: ${queueName}`);
    if (!memoryWorkers.has(queueName)) {
      memoryWorkers.set(queueName, []);
    }
    memoryWorkers.get(queueName)!.push(processor as unknown as (job: MemoryJob) => Promise<unknown>);
    return null;
  }

  return new Worker(queueName, processor, {
    connection: getRedisClient(),
    concurrency,
  });
}

/**
 * 检查队列可用性（用于启动时检测）
 */
export async function checkQueueHealth(): Promise<{ available: boolean; redisVersion: string }> {
  const available = await ensureCompatibility();
  const { version } = await getRedisVersion();
  return { available, redisVersion: version || 'unknown' };
}

/**
 * 关闭所有队列
 */
export async function closeAllQueues(): Promise<void> {
  if (bullMQAvailable) {
    const closePromises: Promise<void>[] = [];
    for (const queue of queues.values()) {
      if (queue) {
        closePromises.push(queue.close());
      }
    }
    queues.clear();
    await Promise.all(closePromises);
  }
  memoryQueues.clear();
  memoryWorkers.clear();
}
