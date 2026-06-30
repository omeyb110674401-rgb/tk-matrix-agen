/**
 * PublishScheduler 测试
 *
 * 所有 DB 调用和 Redis 调用均使用 mock，不连真实服务
 */
import { PublishScheduler } from '../src/services/publish/publish-scheduler';

// Mock 数据库
const mockPool = {
  query: jest.fn(),
  execute: jest.fn(),
};

jest.mock('../src/lib/database', () => ({
  getPool: () => mockPool,
}));

// Mock 队列
const mockAddJob = jest.fn();
jest.mock('../src/lib/queues', () => ({
  addJob: (...args: any[]) => mockAddJob(...args),
  QUEUE_NAMES: {
    SCRIPT: 'tk-script', VIDEO: 'tk-video', PUBLISH: 'tk-publish',
    NURTURE: 'tk-nurture', OUTREACH: 'tk-outreach', RISK: 'tk-risk', VERIFY: 'tk-verify',
  },
  TASK_PRIORITY: { LOW: 1, NORMAL: 2, HIGH: 3, CRITICAL: 4 },
}));

// Mock pipeline
jest.mock('../src/agents/master/pipeline', () => ({
  getPipelineOrchestrator: () => ({
    getPendingPublish: jest.fn().mockResolvedValue([]),
    getJobByVideoId: jest.fn().mockResolvedValue(null),
    completeStep: jest.fn(),
  }),
}));

// Mock logger (silent in tests)
jest.mock('../src/lib/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

describe('PublishScheduler', () => {
  let scheduler: PublishScheduler;

  beforeEach(() => {
    scheduler = new PublishScheduler();
    jest.clearAllMocks();
  });

  describe('getEligibleVideos', () => {
    it('database fallback returns mapped candidates', async () => {
      const mockVideo = {
        video_id: 'vid-001', account_id: 6, pad_code: 'ACP001',
        video_path: '/videos/vid-001.mp4', caption: 'Test caption',
        hashtags: JSON.stringify(['food', 'recipe']), cover_path: '/covers/vid-001.png',
      };
      mockPool.query.mockResolvedValueOnce([[mockVideo], []]);

      const candidates = await scheduler.getEligibleVideos();
      expect(candidates).toHaveLength(1);
      expect(candidates[0].videoId).toBe('vid-001');
      expect(candidates[0].hashtags).toEqual(['food', 'recipe']);
    });

    it('hashtags parse handles JSON string', () => {
      // @ts-ignore
      const result = scheduler['parseHashtags']('["a","b","c"]');
      expect(result).toEqual(['a', 'b', 'c']);
    });

    it('hashtags parse handles array', () => {
      // @ts-ignore
      const result = scheduler['parseHashtags'](['x', 'y']);
      expect(result).toEqual(['x', 'y']);
    });

    it('hashtags parse handles invalid string', () => {
      // @ts-ignore
      const result = scheduler['parseHashtags']('not json');
      expect(result).toEqual([]);
    });
  });

  describe('dispatch', () => {
    it('空候选列表返回零', async () => {
      const result = await scheduler.dispatch([]);
      expect(result).toEqual({ total: 0, dispatched: 0, skipped: 0, reason: '无待发布内容' });
    });

    it('dailyMax限制 — 已达上限的账号跳过', async () => {
      mockPool.query.mockResolvedValueOnce([[{ config_value: '1' }], []]);
      mockPool.query.mockResolvedValueOnce([[{ account_id: 6, published_today: 1 }], []]);
      mockAddJob.mockResolvedValue({});

      const result = await scheduler.dispatch([{
        videoId: 'vid-001', accountId: 6, padCode: 'ACP001',
        videoPath: '/v/v.mp4', caption: 'test', hashtags: [], coverPath: '/c/c.png',
      }]);

      expect(result.dispatched).toBe(0);
      expect(result.skipped).toBe(1);
    });

    it('窗口去重 — 同一账号只发1条', async () => {
      mockPool.query.mockResolvedValueOnce([[{ config_value: '10' }], []]);
      mockPool.query.mockResolvedValueOnce([[], []]);
      mockAddJob.mockResolvedValue({});

      const result = await scheduler.dispatch([
        { videoId: 'vid-001', accountId: 6, padCode: 'ACP001', videoPath: '/v/1.mp4', caption: 'A', hashtags: [], coverPath: '/c/1.png' },
        { videoId: 'vid-002', accountId: 6, padCode: 'ACP001', videoPath: '/v/2.mp4', caption: 'B', hashtags: [], coverPath: '/c/2.png' },
      ]);

      expect(result.dispatched).toBe(1);
      expect(mockAddJob).toHaveBeenCalledTimes(1);
    });
  });
});
