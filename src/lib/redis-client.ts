/**
 * Redis 客户端封装
 * 使用 ioredis 连接
 */
import Redis from 'ioredis';
import { config } from '../config';
import logger from './logger';

let redisClient: Redis | null = null;
let redisVersion: string | null = null;
let redisMajorVersion: number = 0;

export function getRedisClient(): Redis {
  if (redisClient && redisClient.status === 'ready') {
    return redisClient;
  }

  // 清理旧连接，防止泄漏
  if (redisClient) {
    try { redisClient.disconnect(); } catch { /* 旧连接可能已断开 */ }
    redisClient = null;
  }

  redisClient = new Redis({
    host: config.REDIS_HOST,
    port: config.REDIS_PORT,
    password: config.REDIS_PASSWORD || undefined,
    db: config.REDIS_DB,
    maxRetriesPerRequest: null,
    retryStrategy(times: number) {
      if (times > 50) {
        logger.error(`[Redis] 重连超50次，停止重试`);
        return null; // 停止重连
      }
      const delay = Math.min(times * 200, 2000);
      return delay;
    },
  });

  redisClient.on('error', (err: Error) => {
    logger.error('[Redis] Connection error:', err.message);
  });

  redisClient.on('ready', async () => {
    try {
      const info = await redisClient!.info('server');
      const match = info?.match(/redis_version:([0-9.]+)/);
      const ver = match ? match[1] : '?';
      logger.info(`[Redis] Connected (v${ver})`);
    } catch {
      logger.info('[Redis] Connected');
    }
  });

  return redisClient;
}

/**
 * 获取 Redis 版本信息
 */
export async function getRedisVersion(): Promise<{ version: string; major: number }> {
  if (redisVersion) {
    return { version: redisVersion, major: redisMajorVersion };
  }

  const client = getRedisClient();
  try {
    const info = await client.info('server') as string;
    const match = info.match(/redis_version:([0-9.]+)/);
    if (match) {
      redisVersion = match[1];
      redisMajorVersion = parseInt(redisVersion.split('.')[0], 10);
      logger.info(`[Redis] Version: ${redisVersion} (major: ${redisMajorVersion})`);
    }
  } catch (err) {
    logger.warn('[Redis] Failed to get version:', (err as Error).message);
  }

  return { version: redisVersion || 'unknown', major: redisMajorVersion };
}

/**
 * 检查 Redis 版本是否满足 BullMQ 要求（需要 ≥ 5.0）
 */
export async function isBullMQCompatible(): Promise<boolean> {
  const { major } = await getRedisVersion();
  return major >= 5;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('[Redis] Connection closed');
  }
}
