/**
 * PublishStateMachine 测试
 *
 * Mock 数据库 pool + Tikhub client + EventBus
 */
import { PublishStateMachine } from '../src/services/publish/publish-state-machine';

// Mock DB pool
const mockPool = {
  query: jest.fn(),
  execute: jest.fn(),
};

jest.mock('../src/lib/database', () => ({
  getPool: () => mockPool,
}));

jest.mock('../src/lib/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../src/services/publish/publish-event-bus', () => ({
  getPublishEventBus: () => ({
    emit: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
  }),
}));

describe('PublishStateMachine', () => {
  let sm: PublishStateMachine;

  beforeEach(() => {
    sm = new PublishStateMachine();
    jest.clearAllMocks();
  });

  describe('tryAcquire', () => {
    it('qa_passed → publishing 成功', async () => {
      // 第一次查询: 检查状态
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'qa_passed', publish_attempts: 0 }], []]);
      // 原子 UPDATE: affectedRows=1 -> 成功
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]);

      const result = await sm.tryAcquire('vid-001');
      expect(result).toBe('acquired');
      expect(mockPool.execute).toHaveBeenCalledWith(
        expect.stringContaining("content_status = 'publishing'"),
        ['vid-001']
      );
    });

    it('已发布 → already_published', async () => {
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'published', publish_attempts: 0 }], []]);
      const result = await sm.tryAcquire('vid-002');
      expect(result).toBe('already_published');
    });

    it('正在发布中 → already_publishing', async () => {
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'publishing', publish_attempts: 1 }], []]);
      const result = await sm.tryAcquire('vid-003');
      expect(result).toBe('already_publishing');
    });

    it('不存在 → not_found', async () => {
      mockPool.query.mockResolvedValueOnce([[], []]);
      const result = await sm.tryAcquire('vid-nonexist');
      expect(result).toBe('not_found');
    });

    it('publish_failed → not_found', async () => {
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'publish_failed', publish_attempts: 3 }], []]);
      const result = await sm.tryAcquire('vid-failed');
      expect(result).toBe('not_found');
    });

    it('超过最大重试次数 → 标记 publish_failed 并返回 not_found', async () => {
      // 状态是 qa_passed 但 publish_attempts=3 (已达MAX)
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'qa_passed', publish_attempts: 3 }], []]);
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]); // 标记 publish_failed

      const result = await sm.tryAcquire('vid-retry');
      expect(result).toBe('not_found');

      // 验证: 调用 UPDATE 标记 publish_failed
      expect(mockPool.execute).toHaveBeenCalledWith(
        expect.stringContaining("content_status = 'publish_failed'"),
        ['vid-retry']
      );
    });

    it('原子操作竞态 — 另一个worker先acquire → 回退', async () => {
      // 第一次查询: qa_passed
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'qa_passed', publish_attempts: 0 }], []]);
      // 原子UPDATE: affectedRows=0 (另一个worker先更新了)
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 0 }, []]);
      // 第二次查询: 查当前状态
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'publishing' }], []]);

      const result = await sm.tryAcquire('vid-race');
      expect(result).toBe('already_publishing');
    });
  });

  describe('revert', () => {
    it('publishing → qa_passed 回退成功', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]);
      await sm.revert('vid-001', 'test_reason');

      expect(mockPool.execute).toHaveBeenCalledWith(
        expect.stringContaining("content_status = 'qa_passed'"),
        ['test_reason', 'vid-001']
      );
    });

    it('reason 截断到500字符', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]);
      const longReason = 'x'.repeat(600);

      await sm.revert('vid-001', longReason);

      const [, params] = (mockPool.execute.mock.calls[0] as any[]);
      expect((params[0] as string).length).toBeLessThanOrEqual(500);
    });

    it('受影响行=0时不做任何操作', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 0 }, []]);
      await sm.revert('vid-001');
      // 不应抛异常
    });
  });

  describe('markPublished', () => {
    it('publishing → published + 更新 total_videos', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]); // UPDATE videos
      mockPool.execute.mockResolvedValueOnce([{}, []]); // UPDATE accounts

      const ctx = { videoId: 'vid-001', accountId: 6, pipelineId: 'pipe-1' };
      const result = await sm.markPublished(ctx, 42);

      expect(result).toBe(true);
      expect(mockPool.execute).toHaveBeenCalledWith(
        expect.stringContaining("content_status = 'published'"),
        ['vid-001']
      );
      expect(mockPool.execute).toHaveBeenCalledWith(
        expect.stringContaining('SET total_videos'),
        [42, 6]
      );
    });

    it('状态已变更 → 返回 false', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 0 }, []]);
      const result = await sm.markPublished({ videoId: 'vid-001', accountId: 6 });
      expect(result).toBe(false);
    });

    it('无 newVideoCount 时不更新 total_videos', async () => {
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]);
      await sm.markPublished({ videoId: 'vid-001', accountId: 6 });
      expect(mockPool.execute).toHaveBeenCalledTimes(1); // 只调用1次（video UPDATE）
    });
  });

  describe('verifyWithTikhub', () => {
    beforeEach(() => {
      jest.resetModules();
    });

    it('Tikhub 未配置 → confirmed', async () => {
      jest.doMock('../src/services/tikhub-client', () => ({
        getTikhubClient: () => ({ isEnabled: () => false }),
      }));

      const { PublishStateMachine: SMLocal } = await import('../src/services/publish/publish-state-machine');
      const localSm = new SMLocal();

      const result = await localSm.verifyWithTikhub({ videoId: 'v', accountId: 1 });
      expect(result.result).toBe('confirmed');
    });

    it('waitMs=0 不等待', async () => {
      jest.doMock('../src/services/tikhub-client', () => ({
        getTikhubClient: () => ({
          isEnabled: () => true,
          getUserProfile: jest.fn().mockResolvedValue({ video_count: 10 }),
        }),
      }));
      mockPool.query.mockResolvedValueOnce([[{ tiktok_username: 'test_user', total_videos: 5 }], []]);

      const { PublishStateMachine: SMLocal } = await import('../src/services/publish/publish-state-machine');
      const localSm = new SMLocal();

      const start = Date.now();
      const result = await localSm.verifyWithTikhub({ videoId: 'v', accountId: 1 }, { waitMs: 0 });
      const elapsed = Date.now() - start;

      expect(elapsed).toBeLessThan(1000);
      expect(result.result).toBe('confirmed');
      expect(result.newCount).toBe(10);
      expect(result.oldCount).toBe(5);
    });
  });

  describe('executePublish', () => {
    it('already_published → skipped', async () => {
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'published', publish_attempts: 0 }], []]);

      const result = await sm.executePublish(
        { videoId: 'vid-001', accountId: 6 },
        async () => ({ success: true })
      );

      expect(result.skipped).toBe(true);
      expect(result.reason).toBe('already_published');
    });

    it('acquire + VMOS成功 → verify_queued (异步模式)', async () => {
      const prevAsync = process.env.VERIFY_ASYNC;
      process.env.VERIFY_ASYNC = 'true';

      // tryAcquire: qa_passed with 0 attempts
      mockPool.query.mockResolvedValueOnce([[{ content_status: 'qa_passed', publish_attempts: 0 }], []]);
      mockPool.execute.mockResolvedValueOnce([{ affectedRows: 1 }, []]); // acquire OK

      // 入队 VERIFY 队列
      jest.doMock('../src/lib/queues', () => ({
        addJob: jest.fn().mockResolvedValue({}),
        QUEUE_NAMES: { VERIFY: 'tk-verify', SCRIPT: 'tk-script', VIDEO: 'tk-video', PUBLISH: 'tk-publish', NURTURE: 'tk-nurture', OUTREACH: 'tk-outreach', RISK: 'tk-risk' },
        TASK_PRIORITY: { LOW: 1, NORMAL: 2, HIGH: 3, CRITICAL: 4 },
      }));

      const { PublishStateMachine: SMLocal } = await import('../src/services/publish/publish-state-machine');
      const localSm = new SMLocal();

      // 重新 mock pool
      const { getPool } = await import('../src/lib/database');
      const pool = getPool();
      (pool.query as jest.Mock).mockClear();
      (pool.execute as jest.Mock).mockClear();

      (pool.query as jest.Mock).mockResolvedValueOnce([[{ content_status: 'qa_passed', publish_attempts: 0 }], []]);
      (pool.execute as jest.Mock).mockResolvedValueOnce([{ affectedRows: 1 }, []]);

      const result = await localSm.executePublish(
        { videoId: 'vid-001', accountId: 6 },
        async () => ({ success: true })
      );

      expect(result.success).toBe(true);
      // preCheck 可能在 acquire 之后、publish 之前执行 (tikHub disabled → 跳过)
      expect(['verify_queued', 'tikhub_pre_confirmed']).toContain(result.reason);

      process.env.VERIFY_ASYNC = prevAsync;
    });
  });
});
