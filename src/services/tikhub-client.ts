/**
 * Tikhub 数据同步客户端
 *
 * 通过 Tikhub API 采集 TikTok 作品数据，自动同步到 video_stats 表。
 *
 * 核心端点:
 *   - fetch_user_post_videos_v3  → 获取账号主页作品列表
 *   - fetch_one_video_v3         → 获取单个视频播放/点赞/评论/分享
 *   - handler_user_profile       → 获取账号粉丝/关注/获赞
 *
 * 配置: .env → TIKHUB_API_KEY
 *
 * @module TikhubClient
 * @since 2026-05-12
 */
import axios, { AxiosInstance } from 'axios';
import { getPool } from '../lib/database';
import logger from '../lib/logger';

export interface TikhubVideoData {
  video_id: string;
  region?: string;
  title?: string;
  cover?: string;
  duration?: number;
  play_count: number;
  digg_count: number;
  comment_count: number;
  share_count: number;
  download_count: number;
  collect_count: number;
  create_time?: number;
}

export interface TikhubUserProfile {
  sec_user_id: string;
  unique_id: string;
  nickname: string;
  avatar?: string;
  follower_count: number;
  following_count: number;
  total_favorited: number;
  video_count: number;
}

export interface TikhubSyncResult {
  videos_synced: number;
  video_stats_updated: number;
  accounts_updated: number;
  errors: string[];
}

const BASE_URL = process.env.TIKHUB_BASE_URL || 'https://api.tikhub.io';

export class TikhubClient {
  private client: AxiosInstance;
  private enabled: boolean;

  constructor() {
    const apiKey = process.env.TIKHUB_API_KEY || '';
    this.enabled = !!apiKey;
    this.client = axios.create({
      baseURL: BASE_URL,
      timeout: 30000,
      proxy: false,  // 直连，不走系统代理
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });
    if (!this.enabled) logger.info('[Tikhub] API Key 未配置');
    else logger.info('[Tikhub] 已配置');
  }

  isEnabled(): boolean { return this.enabled; }

  /**
   * 通过用户名获取用户信息
   */
  async getUserProfile(username: string): Promise<TikhubUserProfile | null> {
    if (!this.enabled) return null;
    try {
      const r = await this.client.get('/api/v1/tiktok/app/v3/handler_user_profile', {
        params: { unique_id: username },
      });
      const data = r.data?.data?.user || r.data?.data || r.data;
      if (!data?.unique_id) { logger.warn(`[Tikhub] getUserProfile(${username}): 未找到用户`); return null; }
      return {
        sec_user_id: data.sec_uid || data.uid || '',
        unique_id: data.unique_id || username,
        nickname: data.nickname || username,
        avatar: data.avatar_168x168?.url_list?.[0] || data.avatar_medium?.url_list?.[0] || '',
        follower_count: data.follower_count || 0,
        following_count: data.following_count || 0,
        total_favorited: data.total_favorited || 0,
        video_count: data.aweme_count || 0,
      };
    } catch (e: any) {
      logger.warn(`[Tikhub] getUserProfile(${username}): ${e.response?.status} ${e.response?.data?.message || e.message}`);
      return null;
    }
  }

  /**
   * 获取账号发布的作品列表
   */
  async getUserVideos(secUserId: string, maxCount = 30): Promise<TikhubVideoData[]> {
    if (!this.enabled) return [];
    const videos: TikhubVideoData[] = [];
    let cursor = 0;
    try {
      while (videos.length < maxCount) {
        const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_user_post_videos_v3', {
          params: { sec_user_id: secUserId, max_cursor: cursor, count: Math.min(30, maxCount - videos.length) },
        });
        const data = r.data?.data || r.data;
        const list = data?.aweme_list || data?.videos || [];
        if (!list.length) break;
        for (const v of list) {
          const stats = v.statistics || v.stats || {};
          videos.push({
            video_id: v.aweme_id || v.video_id || '',
            region: v.region || '',
            title: v.desc || v.title || '',
            cover: v.cover?.url_list?.[0] || '',
            duration: v.duration || 0,
            play_count: stats.play_count || stats.playCount || 0,
            digg_count: stats.digg_count || stats.diggCount || 0,
            comment_count: stats.comment_count || stats.commentCount || 0,
            share_count: stats.share_count || stats.shareCount || 0,
            download_count: stats.download_count || 0,
            collect_count: stats.collect_count || 0,
            create_time: v.create_time || 0,
          });
        }
        cursor = data?.has_more ? (data?.max_cursor || cursor + list.length) : -1;
        if (cursor <= 0) break;
      }
    } catch (e: any) {
      logger.warn(`[Tikhub] getUserVideos: ${e.response?.status} ${e.response?.data?.message || e.message}`);
    }
    return videos;
  }

  /**
   * 批量获取视频数据（比逐条查快）
   */
  async getMultiVideoStats(videoIds: string[]): Promise<TikhubVideoData[]> {
    if (!this.enabled || !videoIds.length) return [];
    try {
      const r = await this.client.post('/api/v1/tiktok/app/v3/fetch_multi_video_v2', {
        aweme_ids: videoIds,
      });
      const data = r.data?.data || r.data;
      const list = data?.aweme_list || data?.videos || [];
      return list.map((v: any) => {
        const stats = v.statistics || v.stats || {};
        return {
          video_id: v.aweme_id || v.video_id || '',
          title: v.desc || v.title || '',
          cover: v.cover?.url_list?.[0] || '',
          duration: v.duration || 0,
          play_count: stats.play_count || 0,
          digg_count: stats.digg_count || 0,
          comment_count: stats.comment_count || 0,
          share_count: stats.share_count || 0,
          download_count: stats.download_count || 0,
          collect_count: stats.collect_count || 0,
          create_time: v.create_time || 0,
        };
      });
    } catch (e: any) {
      logger.warn(`[Tikhub] getMultiVideoStats: ${e.response?.status} ${e.response?.data?.message || e.message}`);
      return [];
    }
  }

  /**
   * 检测账号国家地区
   */
  async getUserCountry(username: string): Promise<string | null> {
    if (!this.enabled) return null;
    try {
      const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_user_country_by_username', {
        params: { username },
      });
      return r.data?.data?.country || r.data?.country || null;
    } catch (e: any) {
      logger.warn(`[Tikhub] getUserCountry(${username}): ${e.response?.status}`);
      return null;
    }
  }

  /**
   * 搜索视频（竞品分析/找灵感）
   */
  async searchVideos(keyword: string, count = 20, region = 'ID'): Promise<TikhubVideoData[]> {
    if (!this.enabled) return [];
    try {
      const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_video_search_result', {
        params: { keyword, offset: 0, count, region },
      });
      const data = r.data?.data || r.data;
      const list = data?.aweme_list || data?.videos || [];
      return list.map((v: any) => {
        const stats = v.statistics || v.stats || {};
        return {
          video_id: v.aweme_id || v.video_id || '',
          title: v.desc || v.title || '',
          cover: v.cover?.url_list?.[0] || '',
          duration: v.duration || 0,
          play_count: stats.play_count || 0,
          digg_count: stats.digg_count || 0,
          comment_count: stats.comment_count || 0,
          share_count: stats.share_count || 0,
          download_count: stats.download_count || 0,
          collect_count: stats.collect_count || 0,
          create_time: v.create_time || 0,
        };
      });
    } catch (e: any) {
      logger.warn(`[Tikhub] searchVideos(${keyword}): ${e.response?.status} ${e.response?.data?.message || e.message}`);
      return [];
    }
  }

  // ============================================================
  // 趋势/探索
  // ============================================================

  /** 获取每日热门内容 */
  async getTrendingPosts(): Promise<TikhubVideoData[]> {
    if (!this.enabled) return [];
    try {
      const r = await this.client.get('/api/v1/tiktok/web/fetch_trending_post');
      const data = r.data?.data || r.data;
      const list = data?.aweme_list || data?.items || [];
      return list.map((v: any) => {
        const stats = v.statistics || v.stats || {};
        return {
          video_id: v.aweme_id || v.video_id || '', title: v.desc || v.title || '',
          cover: v.cover?.url_list?.[0] || v.video?.cover?.url_list?.[0] || '',
          duration: v.duration || v.video?.duration || 0,
          play_count: stats.play_count || 0, digg_count: stats.digg_count || 0,
          comment_count: stats.comment_count || 0, share_count: stats.share_count || 0,
          download_count: stats.download_count || 0, collect_count: stats.collect_count || 0,
          create_time: v.create_time || 0,
        };
      });
    } catch (e: any) { logger.warn(`[Tikhub] getTrendingPosts: ${e.response?.status}`); return []; }
  }

  /** 获取每日趋势搜索关键词 */
  async getTrendingSearchwords(): Promise<string[]> {
    if (!this.enabled) return [];
    try {
      const r = await this.client.get('/api/v1/tiktok/web/fetch_trending_searchwords');
      const data = r.data?.data || r.data;
      const list = data?.trending_searchwords || data?.trending_words || data?.keywords || [];
      return list.map((item: any) => typeof item === 'string' ? item : (item.word || item.keyword || item.title || ''));
    } catch (e: any) { logger.warn(`[Tikhub] getTrendingSearchwords: ${e.response?.status}`); return []; }
  }

  // ============================================================
  // 话题/Hashtag
  // ============================================================

  /** 获取话题详情 */
  async getHashtagDetail(chId: string): Promise<{ name: string; view_count: number; video_count: number } | null> {
    if (!this.enabled) return null;
    try {
      const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_hashtag_detail', { params: { ch_id: chId } });
      const data = r.data?.data || r.data;
      const tag = data?.ch_info || data?.hashtag || data;
      return { name: tag?.ch_name || tag?.title || '', view_count: tag?.view_count || 0, video_count: tag?.video_count || 0 };
    } catch (e: any) { logger.warn(`[Tikhub] getHashtagDetail: ${e.response?.status}`); return null; }
  }

  /** 获取话题下视频列表 */
  async getHashtagVideos(chId: string, maxCount = 30): Promise<TikhubVideoData[]> {
    if (!this.enabled) return [];
    const videos: TikhubVideoData[] = []; let cursor = 0;
    try {
      while (videos.length < maxCount) {
        const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_hashtag_video_list', {
          params: { ch_id: chId, cursor, count: Math.min(30, maxCount - videos.length) },
        });
        const data = r.data?.data || r.data;
        const list = data?.aweme_list || data?.videos || [];
        if (!list.length) break;
        for (const v of list) {
          const stats = v.statistics || v.stats || {};
          videos.push({
            video_id: v.aweme_id || v.video_id || '', title: v.desc || v.title || '',
            cover: v.cover?.url_list?.[0] || '', duration: v.duration || 0,
            play_count: stats.play_count || 0, digg_count: stats.digg_count || 0,
            comment_count: stats.comment_count || 0, share_count: stats.share_count || 0,
            download_count: stats.download_count || 0, collect_count: stats.collect_count || 0,
            create_time: v.create_time || 0,
          });
        }
        cursor = data?.has_more ? (data?.cursor || cursor + list.length) : -1;
        if (cursor <= 0) break;
      }
    } catch (e: any) { logger.warn(`[Tikhub] getHashtagVideos: ${e.response?.status}`); }
    return videos;
  }

  /** 搜索话题 */
  async searchHashtag(keyword: string, count = 20): Promise<any[]> {
    if (!this.enabled) return [];
    try {
      const r = await this.client.get('/api/v1/tiktok/app/v3/fetch_hashtag_search_result', { params: { keyword, offset: 0, count } });
      const data = r.data?.data || r.data;
      return (data?.hashtag_list || data?.aweme_list || []).map((h: any) => ({
        ch_id: h.ch_id || h.id || '', name: h.ch_name || h.title || '',
        view_count: h.view_count || 0, video_count: h.video_count || h.user_count || 0,
      }));
    } catch (e: any) { logger.warn(`[Tikhub] searchHashtag: ${e.response?.status}`); return []; }
  }

  // ============================================================
  // 数据分析
  // ============================================================

  /** 获取视频表现指标 */
  async getVideoMetrics(awemeId: string): Promise<Record<string, any> | null> {
    if (!this.enabled) return null;
    try {
      const r = await this.client.get('/api/v1/tiktok/analytics/fetch_video_metrics', { params: { aweme_id: awemeId } });
      return r.data?.data || r.data;
    } catch (e: any) { logger.warn(`[Tikhub] getVideoMetrics: ${e.response?.status}`); return null; }
  }

  /** 获取评论关键词分析 */
  async getCommentKeywords(awemeId: string): Promise<string[] | null> {
    if (!this.enabled) return null;
    try {
      const r = await this.client.get('/api/v1/tiktok/analytics/fetch_comment_keywords', { params: { aweme_id: awemeId } });
      return (r.data?.data || r.data)?.keywords || (r.data?.data || r.data)?.word_list || [];
    } catch (e: any) { logger.warn(`[Tikhub] getCommentKeywords: ${e.response?.status}`); return null; }
  }

  // ============================================================
  // 用户发现
  // ============================================================

  /** 搜索用户 */
  async searchUser(keyword: string, count = 20): Promise<TikhubUserProfile[]> {
    if (!this.enabled) return [];
    try {
      const r = await this.client.get('/api/v1/tiktok/web/fetch_search_user', { params: { keyword, offset: 0, count } });
      const data = r.data?.data || r.data;
      return (data?.user_list || data?.users || data?.aweme_list || []).map((u: any) => {
        const user = u.user_info || u.user || u;
        return {
          sec_user_id: user.sec_uid || user.uid || '', unique_id: user.unique_id || '',
          nickname: user.nickname || '', avatar: user.avatar_168x168?.url_list?.[0] || user.avatar_medium?.url_list?.[0] || '',
          follower_count: user.follower_count || 0, following_count: user.following_count || 0,
          total_favorited: user.total_favorited || 0, video_count: user.aweme_count || 0,
        };
      });
    } catch (e: any) { logger.warn(`[Tikhub] searchUser: ${e.response?.status}`); return []; }
  }

  /** 获取粉丝列表 */
  async getUserFans(secUserId: string, maxCount = 50): Promise<TikhubUserProfile[]> {
    if (!this.enabled) return [];
    const users: TikhubUserProfile[] = []; let minTime = 0;
    try {
      while (users.length < maxCount) {
        const r = await this.client.get('/api/v1/tiktok/web/fetch_user_fans', {
          params: { sec_user_id: secUserId, count: Math.min(30, maxCount - users.length), min_time: minTime },
        });
        const data = r.data?.data || r.data;
        const list = data?.followers || data?.user_list || [];
        if (!list.length) break;
        list.forEach((u: any) => users.push({
          sec_user_id: u.sec_uid || u.uid || '', unique_id: u.unique_id || '',
          nickname: u.nickname || '', avatar: u.avatar_168x168?.url_list?.[0] || u.avatar_medium?.url_list?.[0] || '',
          follower_count: u.follower_count || 0, following_count: u.following_count || 0,
          total_favorited: u.total_favorited || 0, video_count: u.aweme_count || 0,
        }));
        minTime = data?.has_more ? (data?.min_time || minTime + list.length) : -1;
        if (minTime <= 0) break;
      }
    } catch (e: any) { logger.warn(`[Tikhub] getUserFans: ${e.response?.status}`); }
    return users;
  }

  /**
   * 全量同步：遍历所有活跃账号 → 拉取作品数据 → 写入 video_stats
   */
  async syncAllPublishedVideos(): Promise<TikhubSyncResult> {
    const result: TikhubSyncResult = { videos_synced: 0, video_stats_updated: 0, accounts_updated: 0, errors: [] };
    if (!this.enabled) {
      result.errors.push('Tikhub API Key 未配置');
      return result;
    }

    const pool = getPool();
    const [accounts] = await pool.query(
      `SELECT id, tiktok_username FROM accounts WHERE tiktok_username IS NOT NULL AND tiktok_username != ''
       AND account_status IN ('nurturing','active','publishing')`
    ) as [any[], any];

    logger.info(`[Tikhub] 开始同步 ${accounts.length} 个账号的数据`);

    for (const acct of accounts) {
      try {
        const profile = await this.getUserProfile(acct.tiktok_username);
        if (!profile) {
          logger.info(`[Tikhub] ${acct.tiktok_username}: 未找到，跳过`);
          continue;
        }

        // 更新账号粉丝等数据 + 国家验证
        await pool.execute(
          `UPDATE accounts SET follower_count=?, following_count=?, total_likes=?, tiktok_uid=?, last_active_time=NOW(), updated_at=NOW() WHERE id=?`,
          [profile.follower_count, profile.following_count, profile.total_favorited, profile.sec_user_id, acct.id]
        );
        result.accounts_updated++;

        // 验证账号国家
        const country = await this.getUserCountry(acct.tiktok_username);
        if (country && country !== 'ID') {
          logger.warn(`[Tikhub] ${acct.tiktok_username} 国家不匹配: ${country} (预期ID)`);
        }

        // 拉取作品列表
        const videos = await this.getUserVideos(profile.sec_user_id, 30);
        for (const v of videos) {
          try {
            // 确认 video_id 存在 → INSERT/UPDATE
            const [existing] = await pool.execute(
              `SELECT id FROM video_stats WHERE video_id=?`, [v.video_id]
            ) as [any[], any];

            if (existing.length > 0) {
              await pool.execute(
                `UPDATE video_stats SET views=?, likes=?, comments=?, shares=?, saves=?, watch_time_sec=?, completion_rate=?,
                 snapshot_at=NOW() WHERE video_id=?`,
                [v.play_count, v.digg_count, v.comment_count, v.share_count, v.collect_count,
                 Math.round(v.duration || 0), (v.duration || 0) > 0 && v.play_count > 0 ? 0.5 : 0,
                 v.video_id]
              );
            } else {
              await pool.execute(
                `INSERT INTO video_stats (video_id, account_id, views, likes, comments, shares, saves, watch_time_sec, completion_rate, snapshot_at, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [v.video_id, acct.id, v.play_count, v.digg_count, v.comment_count, v.share_count,
                 v.collect_count, Math.round(v.duration || 0), 0.5]
              );
            }
            result.video_stats_updated++;
          } catch (e: any) {
            result.errors.push(`video_stats ${v.video_id}: ${e.message}`);
          }
        }
        result.videos_synced += videos.length;

        // 避免频繁请求
        await new Promise(r => setTimeout(r, 500));
      } catch (e: any) {
        result.errors.push(`${acct.tiktok_username}: ${e.message}`);
      }
    }

    logger.info(`[Tikhub] 同步完成: ${result.accounts_updated}个账号, ${result.videos_synced}个视频, ${result.video_stats_updated}条记录`);
    return result;
  }
}

let client: TikhubClient | null = null;
export function getTikhubClient(): TikhubClient {
  if (!client) client = new TikhubClient();
  return client;
}
