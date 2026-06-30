/**
 * 发布事件总线 — 解耦 StateMachine 副作用
 *
 * 事件:
 *   publish:acquired   — 获取发布锁成功
 *   publish:success    — 发布+验证全部成功
 *   publish:failed     — 发布失败 (平台API 或 Tikhub)
 *   publish:reverted   — 状态回退到 qa_passed
 *   publish:skipped    — 跳过 (已发布/正在发布/未找到)
 *
 * 设计原则:
 *   1. 同步 emit，listener 内部异常不影响主流程
 *   2. StateMachine 只负责状态转换 + emit 事件
 *   3. 副作用 (pipeline推进、统计、告警、审计) 由 subscriber 独立处理
 *   4. 支持 feature flag 控制是否启用事件驱动
 *
 * @module PublishEventBus
 * @since 2026-05-26
 */
import { EventEmitter } from 'events';
import logger from '../../lib/logger';

// ─── 事件类型定义 ─────────────────────────────────────────────

export interface PublishAcquiredEvent {
  videoId: string;
  accountId: number;
  timestamp: Date;
}

export interface PublishSuccessEvent {
  videoId: string;
  accountId: number;
  pipelineId?: string;
  newVideoCount?: number;
  oldVideoCount?: number;
  durationMs?: number;
  timestamp: Date;
}

export interface PublishFailedEvent {
  videoId: string;
  accountId: number;
  pipelineId?: string;
  reason: string;
  phase: 'vmos' | 'tikhub' | 'acquire' | 'unknown';
  timestamp: Date;
}

export interface PublishRevertedEvent {
  videoId: string;
  reason: string;
  timestamp: Date;
}

export interface PublishSkippedEvent {
  videoId: string;
  reason: string;
  timestamp: Date;
}

export type PublishEventMap = {
  'publish:acquired': PublishAcquiredEvent;
  'publish:success': PublishSuccessEvent;
  'publish:failed': PublishFailedEvent;
  'publish:reverted': PublishRevertedEvent;
  'publish:skipped': PublishSkippedEvent;
};

// ─── EventBus 实现 ────────────────────────────────────────────

class PublishEventBus {
  private emitter = new EventEmitter();
  private enabled: boolean;

  constructor() {
    this.enabled = process.env.PUBLISH_EVENT_BUS !== 'false';
    this.emitter.setMaxListeners(20);
  }

  emit<K extends keyof PublishEventMap>(event: K, data: PublishEventMap[K]): void {
    if (!this.enabled) return;
    try {
      this.emitter.emit(event, data);
    } catch (e: any) {
      // EventBus 不应该影响主流程
      logger.error(`[PublishEventBus] emit ${event} error: ${e.message}`);
    }
  }

  on<K extends keyof PublishEventMap>(event: K, handler: (data: PublishEventMap[K]) => void): void {
    this.emitter.on(event, (data) => {
      try {
        handler(data);
      } catch (e: any) {
        logger.error(`[PublishEventBus] handler ${event} error: ${e.message}`);
      }
    });
  }

  off<K extends keyof PublishEventMap>(event: K, handler: (data: PublishEventMap[K]) => void): void {
    this.emitter.off(event, handler);
  }

  /** 获取当前注册的 listener 数量 (调试用) */
  listenerCount(event: keyof PublishEventMap): number {
    return this.emitter.listenerCount(event);
  }

  /** 关闭事件总线 */
  disable(): void {
    this.enabled = false;
  }

  /** 启用事件总线 */
  enable(): void {
    this.enabled = true;
  }
}

// ─── 单例 ─────────────────────────────────────────────────────

let instance: PublishEventBus | null = null;

export function getPublishEventBus(): PublishEventBus {
  if (!instance) instance = new PublishEventBus();
  return instance;
}

// ─── 默认 Subscribers (注册时自动绑定) ────────────────────────

export function registerDefaultSubscribers(): void {
  const bus = getPublishEventBus();

  // Subscriber 1: 审计日志
  bus.on('publish:success', async (data) => {
    try {
      const { opLog } = await import('../../lib/operation-logger');
      await opLog('publish-event', 'publish_success', data.videoId, {
        accountId: data.accountId,
        newVideoCount: data.newVideoCount,
        durationMs: data.durationMs,
      }, 'success');
    } catch (e: any) {
      logger.debug(`[PublishEventBus] audit log failed: ${e.message}`);
    }
  });

  bus.on('publish:failed', async (data) => {
    try {
      const { opLog } = await import('../../lib/operation-logger');
      await opLog('publish-event', 'publish_failed', data.videoId, {
        accountId: data.accountId,
        reason: data.reason,
        phase: data.phase,
      }, 'fail');
    } catch (e: any) {
      logger.debug(`[PublishEventBus] audit log failed: ${e.message}`);
    }
  });

  // Subscriber 2: Pipeline 推进 (publish:success 时完成 pipeline)
  bus.on('publish:success', async (data) => {
    if (!data.pipelineId) return;
    try {
      const { getPipelineOrchestrator } = await import('../../agents/master/pipeline');
      await getPipelineOrchestrator().completeStep(data.pipelineId, { success: true });
    } catch (e: any) {
      logger.error(`[PublishEventBus] pipeline complete failed: ${data.pipelineId} - ${e.message}`);
    }
  });

  // Subscriber 3: Pipeline 失败 (tikhub api_failed 时)
  bus.on('publish:failed', async (data) => {
    if (!data.pipelineId || data.phase !== 'tikhub') return;
    try {
      const { getPipelineOrchestrator } = await import('../../agents/master/pipeline');
      await getPipelineOrchestrator().failStep(data.pipelineId, data.reason);
    } catch (e: any) {
      logger.error(`[PublishEventBus] pipeline fail failed: ${data.pipelineId} - ${e.message}`);
    }
  });

  logger.info('[PublishEventBus] 默认 subscribers 已注册 (audit + pipeline)');
}
