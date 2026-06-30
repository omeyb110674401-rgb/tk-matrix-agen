/**
 * 集中配置模块 — 所有环境变量统一从这里加载
 *
 * 设计原则:
 *   1. .env 是唯一真相源 (dotenv.config({override:true}) 在 index.ts 最顶部执行)
 *   2. 必填变量缺失 → 启动报错，不静默降级
 *   3. 可选变量有默认值，集中在同一文件管理
 *   4. 所有其他模块 import { config } from './config'，禁止直接读 process.env
 */
import logger from './lib/logger';

// ============================================================
// 云手机平台
// ============================================================
const CLOUD_PLATFORM = process.env.CLOUD_PLATFORM || 'chinac';
const CHINAC_ACCESS_KEY_ID = process.env.CHINAC_ACCESS_KEY_ID;
const CHINAC_ACCESS_KEY_SECRET = process.env.CHINAC_ACCESS_KEY_SECRET;
const CHINAC_REGION = process.env.CHINAC_REGION;
const CHINAC_IMAGE_ID = process.env.CHINAC_IMAGE_ID || 'i-n413ursq59gzg101';
const CHINAC_ADB_WHITELIST_IP = process.env.CHINAC_ADB_WHITELIST_IP || '158.247.212.115';
const VMOS_TK_PACKAGE = process.env.VMOS_TK_PACKAGE || 'com.ss.android.ugc.trill';

// ============================================================
// 数据库
// ============================================================
const MYSQL_HOST = process.env.MYSQL_HOST || 'localhost';
const MYSQL_PORT = parseInt(process.env.MYSQL_PORT || '3306', 10);
const MYSQL_USER = process.env.MYSQL_USER || 'root';
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || '';
const MYSQL_DATABASE = process.env.MYSQL_DATABASE || 'tk_matrix';
const MYSQL_POOL_SIZE = parseInt(process.env.MYSQL_POOL_SIZE || '60', 10);

// ============================================================
// Redis
// ============================================================
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || '';
const REDIS_DB = parseInt(process.env.REDIS_DB || '0', 10);

// ============================================================
// LLM / AI
// ============================================================
const XIAOMA_API_KEY = process.env.XIAOMA_API_KEY || '';
const XIAOMA_BASE_URL = process.env.XIAOMA_BASE_URL || 'https://xiaoma.best/v1';
const XIAOMA_CLAUDE_MODEL = process.env.XIAOMA_CLAUDE_MODEL || 'claude-opus-4-7-latest';
const CLAUDE_BASE_URL = process.env.CLAUDE_BASE_URL || 'https://api.anthropic.com/v1';
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-4-20250514';
const GPT4O_BASE_URL = process.env.GPT4O_BASE_URL || 'https://api.openai.com/v1';
const GPT4O_MODEL = process.env.GPT4O_MODEL || 'gpt-4o-mini';
const QWEN_BASE_URL = process.env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const GROK_BASE_URL = process.env.GROK_BASE_URL || 'https://api.x.ai/v1';
const GROK_API_KEY = process.env.GROK_API_KEY || '';
const KLING_BASE_URL = process.env.KLING_BASE_URL || 'https://api.klingai.com';

// ============================================================
// Worker 并发
// ============================================================
const NURTURE_CONCURRENCY = parseInt(process.env.NURTURE_CONCURRENCY || '20', 10);
const NURTURE_MIN_COOLDOWN_MS = parseInt(process.env.NURTURE_MIN_COOLDOWN_MS || '120000', 10);
const NURTURE_MAX_CONCURRENCY = parseInt(process.env.NURTURE_MAX_CONCURRENCY || '20', 10);
const PUBLISH_CONCURRENCY = parseInt(process.env.PUBLISH_CONCURRENCY || '3', 10);
const OUTREACH_CONCURRENCY = parseInt(process.env.OUTREACH_CONCURRENCY || '5', 10);
const IMAGE_CONCURRENCY = parseInt(process.env.IMAGE_CONCURRENCY || '3', 10);
const VERIFY_CONCURRENCY = parseInt(process.env.VERIFY_CONCURRENCY || '2', 10);
const MAX_DEVICE_CONCURRENCY = parseInt(process.env.MAX_DEVICE_CONCURRENCY || '5', 10);
const MAX_ACCOUNT_CONCURRENCY = parseInt(process.env.MAX_ACCOUNT_CONCURRENCY || '20', 10);
const MAX_BROWSER_CONCURRENCY = parseInt(process.env.MAX_BROWSER_CONCURRENCY || '20', 10);

// ============================================================
// 调度
// ============================================================
const PUBLISH_WINDOWS = (process.env.PUBLISH_WINDOWS || '14,16,18,21').split(',').map(Number);

// ============================================================
// 超时 / 锁
// ============================================================
const DEVICE_MUTEX_TIMEOUT_MS = parseInt(process.env.DEVICE_MUTEX_TIMEOUT_MS || '30000', 10);

// ============================================================
// Bright Data 代理桥接
// ============================================================
const BRIGHTDATA_ZONE_NAME = process.env.BRIGHTDATA_ZONE_NAME || '';
const BRIGHTDATA_ZONE_PASSWORD = process.env.BRIGHTDATA_ZONE_PASSWORD || '';
const BRIDGE_MANAGER_URL = process.env.BRIDGE_MANAGER_URL || 'http://localhost:22999';
const BRIDGE_DEFAULT_COUNTRY = process.env.BRIDGE_DEFAULT_COUNTRY || 'ID';
const BRIDGE_PORT_RANGE_START = parseInt(process.env.BRIDGE_PORT_RANGE_START || '24000', 10);
const BRIDGE_PORT_RANGE_END = parseInt(process.env.BRIDGE_PORT_RANGE_END || '24009', 10);

// ============================================================
// 外部API
// ============================================================
const TIKHUB_BASE_URL = process.env.TIKHUB_BASE_URL || 'https://api.tikhub.io';
const WA_API_URL = process.env.WA_API_URL || 'https://graph.facebook.com/v18.0';

// ============================================================
// Dashboard / 系统
// ============================================================
const DASHBOARD_PORT = parseInt(process.env.DASHBOARD_PORT || '3099', 10);
const DASHBOARD_USER = process.env.DASHBOARD_USER || 'admin';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const CONTENT_MODE = process.env.CONTENT_MODE || 'video';
const HEARTBEAT_INTERVAL_MS = parseInt(process.env.HEARTBEAT_INTERVAL_MS || '30000', 10);

// ============================================================
// 启动自检
// ============================================================

/** 必填变量校验 */
function validate() {
  const required: Record<string, string | undefined> = {
    CHINAC_ACCESS_KEY_ID,
    CHINAC_ACCESS_KEY_SECRET,
    CHINAC_REGION,
    MYSQL_HOST,
    MYSQL_USER,
    MYSQL_DATABASE,
    REDIS_HOST,
    XIAOMA_API_KEY,
  };
  const missing = Object.entries(required).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    const msg = `[Config] 缺少必填环境变量: ${missing.join(', ')}。请在 .env 中配置`;
    logger.error(msg);
    throw new Error(msg);
  }
  // 警告项
  if (!MYSQL_PASSWORD) logger.warn('[Config] MYSQL_PASSWORD 未设置（若无密码则可忽略）');
  if (!REDIS_PASSWORD) logger.warn('[Config] REDIS_PASSWORD 未设置（若无密码则可忽略）');
  logger.info(`[Config] 平台=${CLOUD_PLATFORM} region=${CHINAC_REGION} mysql=${MYSQL_HOST}:${MYSQL_PORT} redis=${REDIS_HOST}:${REDIS_PORT}`);
}

export const config = {
  // 平台
  CLOUD_PLATFORM,
  CHINAC_ACCESS_KEY_ID,
  CHINAC_ACCESS_KEY_SECRET,
  CHINAC_REGION,
  CHINAC_IMAGE_ID,
  CHINAC_ADB_WHITELIST_IP,
  VMOS_TK_PACKAGE,
  // 数据库
  MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE, MYSQL_POOL_SIZE,
  // Redis
  REDIS_HOST, REDIS_PORT, REDIS_PASSWORD, REDIS_DB,
  // LLM
  XIAOMA_API_KEY, XIAOMA_BASE_URL, XIAOMA_CLAUDE_MODEL,
  CLAUDE_BASE_URL, CLAUDE_MODEL,
  GPT4O_BASE_URL, GPT4O_MODEL,
  QWEN_BASE_URL,
  GROK_BASE_URL, GROK_API_KEY,
  KLING_BASE_URL,
  // Worker
  NURTURE_CONCURRENCY, NURTURE_MIN_COOLDOWN_MS, NURTURE_MAX_CONCURRENCY,
  PUBLISH_CONCURRENCY, OUTREACH_CONCURRENCY,
  IMAGE_CONCURRENCY, VERIFY_CONCURRENCY,
  MAX_DEVICE_CONCURRENCY, MAX_ACCOUNT_CONCURRENCY, MAX_BROWSER_CONCURRENCY,
  // 调度
  PUBLISH_WINDOWS,
  // 超时
  DEVICE_MUTEX_TIMEOUT_MS,
  // Bright Data 代理
  BRIGHTDATA_ZONE_NAME, BRIGHTDATA_ZONE_PASSWORD,
  BRIDGE_MANAGER_URL, BRIDGE_DEFAULT_COUNTRY,
  BRIDGE_PORT_RANGE_START, BRIDGE_PORT_RANGE_END,
  // 外部API
  TIKHUB_BASE_URL,
  WA_API_URL,
  // 系统
  DASHBOARD_PORT, DASHBOARD_USER,
  LOG_LEVEL, CONTENT_MODE, HEARTBEAT_INTERVAL_MS,
  // 校验
  validate,
};

/** 内容模式: 'video' | 'image_text'（独立导出，供 pipeline 读取 DB content_type 做一致性校验） */
export { CONTENT_MODE };
