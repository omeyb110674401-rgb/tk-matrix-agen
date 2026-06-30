/**
 * 内容生产流水线编排器
 *
 * 图文模式: script → image(封面生成) → publish(发布)
 * 事件驱动: ScriptGenerator.createJob → Redis(image) → VideoWorker.generate_images_only → publish
 *
 * @module PipelineOrchestrator
 * @since 2026-03-25 (原6步设计)
 * @updated 2026-05-23 (图文模式: 恢复image步骤, 封面生成后推进publish)
 */
import logger from '../../lib/logger';
import { addJob, QUEUE_NAMES, TASK_PRIORITY } from '../../lib/queues';
import { getRedisClient } from '../../lib/redis-client';
import { getAlertNotifier } from '../../lib/alert-notifier';

export type PipelineStep = 'script' | 'image' | 'video' | 'qa' | 'publish';

export interface PipelineJob {
  id: string;
  currentStep: PipelineStep;
  steps: PipelineStep[];
  scriptId?: string;
  videoId?: string;
  retries: number;
  maxRetries: number;
  createdAt: Date;
  updatedAt: Date;
}

const STEP_QUEUE_MAP: Record<PipelineStep, string> = {
  script: QUEUE_NAMES.SCRIPT,
  image: QUEUE_NAMES.VIDEO,
  video: QUEUE_NAMES.VIDEO,
  qa: QUEUE_NAMES.VIDEO,
  publish: QUEUE_NAMES.PUBLISH,
};

const STEP_PRIORITY_MAP: Record<PipelineStep, number> = {
  script: TASK_PRIORITY.NORMAL,
  image: TASK_PRIORITY.NORMAL,
  video: TASK_PRIORITY.NORMAL,
  qa: TASK_PRIORITY.HIGH,
  publish: TASK_PRIORITY.HIGH,
};

const PIPELINE_KEY_PREFIX = 'pipeline:job:';
const PIPELINE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 天

// 索引 key: 按步骤分组的 Set，避免 KEYS * 全扫描
const INDEX_PREFIX = 'pipeline:idx:';
// pipeline:idx:image → Set<jobId>
// pipeline:idx:publish → Set<jobId>
// pipeline:video:<videoId> → jobId (反查索引)

export class PipelineOrchestrator {
  private redis = getRedisClient();

  async createJob(videoId?: string, videoMode = false, skipAdvance = false): Promise<string> {
    // 从 videos 表读取 content_type 来决定 pipeline 模式（强一致性）
    let isVideoMode = videoMode;
    if (videoId) {
      try {
        const { getPool } = await import('../../lib/database');
        const pool = getPool();
        const [rows] = await pool.execute('SELECT content_type FROM videos WHERE video_id=?', [videoId]);
        const dbContentType = (rows as any[])[0]?.content_type;
        if (dbContentType) {
          isVideoMode = dbContentType === 'video';
        }
        // content_type 为空时回退到调用方传入的 videoMode（向后兼容）
      } catch {
        logger.warn(`[Pipeline] 读取 content_type 失败，回退到 videoMode 参数`);
      }
    }
    const jobId = `pipe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const steps: PipelineStep[] = isVideoMode
      ? ['image', 'video', 'qa', 'publish']
      : ['image', 'publish'];
    const job: PipelineJob = {
      id: jobId,
      currentStep: 'image',
      steps,
      videoId,
      retries: 0,
      maxRetries: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await this.saveJob(job);
    // 写入索引
    await this.addToIndex(job.currentStep, jobId);
    if (videoId) {
      await this.redis.set(`${INDEX_PREFIX}video:${videoId}`, jobId, 'EX', PIPELINE_TTL_SECONDS);
    }
    if (!skipAdvance) {
      // 立即推进到当前步骤 → 入队列触发
      await this.advanceStep(job);
    }
    const modeLabel = isVideoMode ? '视频(封面→AI视频→质检→发布)' : '图文(封面→发布)';
    logger.info(`[Pipeline] 创建: ${jobId} video=${videoId} → ${modeLabel}${skipAdvance ? ' (等待)' : ''}`);
    return jobId;
  }

  async completeStep(jobId: string, result: Record<string, unknown>): Promise<void> {
    const job = await this.getJob(jobId);
    if (!job) {
      logger.warn(`[Pipeline] 任务不存在: ${jobId}`);
      return;
    }

    const currentStep = job.currentStep;

    switch (currentStep) {
      case 'script':
        logger.info(`[Pipeline] 脚本完成: ${jobId} → 推进到 image`);
        break;
      case 'image':
        logger.info(`[Pipeline] 封面生成完成: ${jobId}`);
        break;
      case 'video':
        logger.info(`[Pipeline] 视频制作完成: ${jobId} → 推进到 qa`);
        break;
      case 'qa':
        logger.info(`[Pipeline] 质检完成: ${jobId} → 推进到 publish`);
        break;
      case 'publish':
        logger.info(`[Pipeline] 流水线完成: ${jobId}`);
        await this.removeFromIndex('publish', jobId);
        await this.redis.del(`${PIPELINE_KEY_PREFIX}${jobId}`);
        if (job.videoId) await this.redis.del(`${INDEX_PREFIX}video:${job.videoId}`);
        return;
    }

    const nextIndex = job.steps.indexOf(currentStep) + 1;
    if (nextIndex >= job.steps.length) {
      logger.info(`[Pipeline] 所有步骤完成: ${jobId}`);
      await this.removeFromIndex(currentStep, jobId);
      await this.redis.del(`${PIPELINE_KEY_PREFIX}${jobId}`);
      if (job.videoId) await this.redis.del(`${INDEX_PREFIX}video:${job.videoId}`);
      return;
    }

    // 更新索引: 从旧步骤移除，加入新步骤
    await this.removeFromIndex(currentStep, jobId);
    job.currentStep = job.steps[nextIndex];
    job.updatedAt = new Date();
    await this.saveJob(job);
    await this.addToIndex(job.currentStep, jobId);
    await this.advanceStep(job);
  }

  async failStep(jobId: string, error: string): Promise<void> {
    const job = await this.getJob(jobId);
    if (!job) return;

    logger.error(`[Pipeline] 步骤${job.currentStep}失败: ${jobId} - ${error}`);

    if (job.retries < job.maxRetries) {
      job.retries++;
      job.updatedAt = new Date();
      await this.saveJob(job);
      await this.advanceStep(job);
      logger.info(`[Pipeline] 重试(${job.retries}/${job.maxRetries}): ${jobId} 当前步骤=${job.currentStep}`);
    } else {
      // 最终失败: 移入 DLQ 保留现场 + 告警通知
      const finalError = `${job.currentStep}:${error}`;
      logger.error(`[Pipeline] 流水线最终失败: ${jobId} → DLQ`);

      // 保存到 DLQ (Redis Set, TTL 30天)
      const dlqEntry = JSON.stringify({
        jobId, videoId: job.videoId, step: job.currentStep,
        error, retries: job.retries, failedAt: new Date().toISOString(),
      });
      await this.redis.sadd('pipeline:dlq', dlqEntry);
      await this.redis.expire('pipeline:dlq', 30 * 24 * 60 * 60); // 30天

      // 发送告警通知
      try {
        getAlertNotifier().sendAlert({
          title: `Pipeline 最终失败: ${job.currentStep}`,
          level: 'critical',
          message: `jobId=${jobId} videoId=${job.videoId || '-'} step=${job.currentStep} error=${error}`,
        }).catch((e: any) => logger.warn(`[Pipeline] 告警通知发送失败: ${e.message}`));
      } catch { logger.warn(`[Pipeline] 通知发送异常 jobId=${jobId}`); /* 通知失败不阻塞 */ }

      // 清理索引（job 不再追进下一步，但保留在 DLQ）
      await this.removeFromIndex(job.currentStep, jobId);
      await this.redis.del(`${PIPELINE_KEY_PREFIX}${jobId}`);
      if (job.videoId) await this.redis.del(`${INDEX_PREFIX}video:${job.videoId}`);
    }
  }

  /** 获取所有 DLQ 中的失败 job */
  async getDLQJobs(): Promise<any[]> {
    const entries = await this.redis.smembers('pipeline:dlq');
    return entries.map(e => {
      try { return JSON.parse(e); } catch { logger.warn('[Pipeline] DLQ JSON 解析失败'); return { raw: e }; }
    });
  }

  async getJobStatus(jobId: string): Promise<PipelineJob | null> {
    return this.getJob(jobId);
  }

  /** 获取所有待发布的 pipeline job — 优先索引，fallback KEYS */
  async getPendingPublish(): Promise<PipelineJob[]> {
    return this.getJobsByStep('publish');
  }

  /** 获取所有待处理图片生成的 pipeline job — 优先索引，fallback KEYS */
  async getPendingImageGen(): Promise<PipelineJob[]> {
    return this.getJobsByStep('image');
  }

  /** 按 videoId 查找对应的 pipeline job (O(1)) */
  async getJobByVideoId(videoId: string): Promise<PipelineJob | null> {
    const jobId = await this.redis.get(`${INDEX_PREFIX}video:${videoId}`);
    if (!jobId) return null;
    return this.getJob(jobId);
  }

  /** 通用: 按步骤获取 job 列表，优先索引，fallback KEYS 扫描 */
  private async getJobsByStep(step: PipelineStep): Promise<PipelineJob[]> {
    // 尝试从索引读取
    const indexKey = `${INDEX_PREFIX}${step}`;
    const jobIds = await this.redis.smembers(indexKey);

    if (jobIds.length > 0) {
      const jobs: PipelineJob[] = [];
      for (const jid of jobIds) {
        const job = await this.getJob(jid);
        if (job && job.currentStep === step) {
          jobs.push(job);
        } else {
          // 索引腐化: job 不存在或步骤已变，清理
          await this.redis.srem(indexKey, jid);
        }
      }
      return jobs;
    }

    // Fallback: KEYS 扫描 (兼容旧数据，无索引时)
    const keys = await this.redis.keys(`${PIPELINE_KEY_PREFIX}*`);
    const jobs: PipelineJob[] = [];
    for (const key of keys) {
      const data = await this.redis.get(key);
      if (!data) continue;
      try {
        const job = JSON.parse(data) as PipelineJob;
        if (job.currentStep === step) {
          jobs.push(job);
          // 顺便修复索引
          await this.addToIndex(step, job.id);
        }
      } catch { logger.warn(`[Pipeline] getJobsByStep JSON 解析失败 key=${key}`); /* skip malformed */ }
    }
    return jobs;
  }

  private async advanceStep(job: PipelineJob): Promise<void> {
    const queueName = STEP_QUEUE_MAP[job.currentStep];
    const priority = STEP_PRIORITY_MAP[job.currentStep];

    // 步骤 → worker action 映射
    const STEP_ACTION: Record<PipelineStep, string> = {
      script: 'generate_batch',
      image: 'generate_images_only',
      video: 'generate_video_assets',
      qa: 'qa_check_single',
      publish: 'publish',
    };

    await addJob(queueName, job.id, {
      pipelineId: job.id,
      step: job.currentStep,
      action: STEP_ACTION[job.currentStep],
      videoId: job.videoId,
    }, priority);

    logger.info(`[Pipeline] 推进到 ${job.currentStep}: ${job.id} → ${queueName}(${STEP_ACTION[job.currentStep]})`);
  }

  private async saveJob(job: PipelineJob): Promise<void> {
    await this.redis.set(
      `${PIPELINE_KEY_PREFIX}${job.id}`,
      JSON.stringify(job),
      'EX',
      PIPELINE_TTL_SECONDS
    );
  }

  private async getJob(jobId: string): Promise<PipelineJob | null> {
    const data = await this.redis.get(`${PIPELINE_KEY_PREFIX}${jobId}`);
    if (!data) return null;
    try {
      return JSON.parse(data) as PipelineJob;
    } catch {
      logger.warn(`[Pipeline] getJob JSON 解析失败: ${jobId}`);
      return null;
    }
  }

  // ─── 索引操作 ───────────────────────────────────────────────────

  private async addToIndex(step: PipelineStep, jobId: string): Promise<void> {
    await this.redis.sadd(`${INDEX_PREFIX}${step}`, jobId);
  }

  private async removeFromIndex(step: PipelineStep, jobId: string): Promise<void> {
    await this.redis.srem(`${INDEX_PREFIX}${step}`, jobId);
  }
}

let orchestrator: PipelineOrchestrator | null = null;

export function getPipelineOrchestrator(): PipelineOrchestrator {
  if (!orchestrator) orchestrator = new PipelineOrchestrator();
  return orchestrator;
}
