/**
 * 统一错误码体系 — 结构化错误分类 + 日志可检索
 *
 * 使用:
 *   throw new AppError(ErrorCode.PUBLISH_VMOS_FAILED, '设备离线', 'ACP001');
 *
 * 日志 grep:
 *   grep '[TK-ERR-PUB-002]' combined.log
 *
 * @module error-codes
 * @since 2026-05-26
 */

// ─── 错误码枚举 ─────────────────────────────────────────────────

export const ErrorCode = {
  // 通用
  UNKNOWN: 'TK-ERR-SYS-001',
  DB_QUERY_FAILED: 'TK-ERR-SYS-002',
  REDIS_FAILED: 'TK-ERR-SYS-003',
  CONFIG_MISSING: 'TK-ERR-SYS-004',
  CHINAC_API_FAILED: 'TK-ERR-SYS-005',         // ChinaC 管理API失败
  NETWORK_FAILED: 'TK-ERR-SYS-006',           // 网络/DNS不可达
  STARTUP_FAILED: 'TK-ERR-SYS-007',           // 系统启动自检失败

  // 发布 (PUB)
  PUBLISH_ACQUIRE_FAILED: 'TK-ERR-PUB-001',
  PUBLISH_VMOS_FAILED: 'TK-ERR-PUB-002',         // 平台发布失败 (VMOS/ChinaC)
  PUBLISH_TITLE_FAILED: 'TK-ERR-PUB-003',
  PUBLISH_COVER_UPLOAD_FAILED: 'TK-ERR-PUB-004',
  PUBLISH_TIKHUB_API_FAILED: 'TK-ERR-PUB-005',
  PUBLISH_TIKHUB_PENDING: 'TK-ERR-PUB-006',
  PUBLISH_MAX_RETRIES: 'TK-ERR-PUB-007',
  PUBLISH_ALREADY_DONE: 'TK-ERR-PUB-008',

  // 设备 (DEV)
  DEVICE_OFFLINE: 'TK-ERR-DEV-001',
  DEVICE_TIMEOUT: 'TK-ERR-DEV-002',
  DEVICE_MUTEX_TIMEOUT: 'TK-ERR-DEV-003',
  DEVICE_LIFECYCLE_ERROR: 'TK-ERR-DEV-004',
  DEVICE_SHELL_FAILED: 'TK-ERR-DEV-005',        // Shell命令执行失败 (retryable)
  DEVICE_SHELL_RETRIES_EXHAUSTED: 'TK-ERR-DEV-006',  // Shell重试耗尽
  DEVICE_ADB_AUTH_FAILED: 'TK-ERR-DEV-007',     // ADB直连认证失败
  DEVICE_PROXY_BIND_FAILED: 'TK-ERR-DEV-008',   // 代理绑定失败
  DEVICE_REDSOCKS_FAILED: 'TK-ERR-DEV-009',     // redsocks配置/启动失败
  DEVICE_TIKTOK_INSTALL_FAILED: 'TK-ERR-DEV-010', // TikTok安装失败
  DEVICE_WARMUP_FAILED: 'TK-ERR-DEV-011',       // 预热失败

  // 账号 (ACC)
  ACCOUNT_BANNED: 'TK-ERR-ACC-001',
  ACCOUNT_SUSPENDED: 'TK-ERR-ACC-002',
  ACCOUNT_LOGIN_FAILED: 'TK-ERR-ACC-003',
  ACCOUNT_PHASE_INSUFFICIENT: 'TK-ERR-ACC-004',

  // 脚本生成 (GEN)
  SCRIPT_LLM_FAILED: 'TK-ERR-GEN-001',
  SCRIPT_QA_FAILED: 'TK-ERR-GEN-002',
  SCRIPT_SKILL_MISSING: 'TK-ERR-GEN-003',
  SCRIPT_DEDUP_BLOCKED: 'TK-ERR-GEN-004',

  // 图片生成 (IMG)
  IMAGE_GEN_FAILED: 'TK-ERR-IMG-001',
  IMAGE_VERIFY_FAILED: 'TK-ERR-IMG-002',

  // Tikhub (TKH)
  TIKHUB_API_ERROR: 'TK-ERR-TKH-001',
  TIKHUB_RATE_LIMITED: 'TK-ERR-TKH-002',
  TIKHUB_USER_NOT_FOUND: 'TK-ERR-TKH-003',

  // 养号 (NUR)
  NURTURE_ACTION_FAILED: 'TK-ERR-NUR-001',
  NURTURE_SESSION_EXPIRED: 'TK-ERR-NUR-002',

  // 引流 (OUT)
  OUTREACH_FAILED: 'TK-ERR-OUT-001',
  OUTREACH_RATE_LIMITED: 'TK-ERR-OUT-002',
} as const;

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode];

// ─── 错误类 ─────────────────────────────────────────────────────

export class AppError extends Error {
  readonly code: ErrorCodeType;
  readonly target?: string;
  readonly timestamp: Date;
  readonly recoverable: boolean;

  constructor(
    code: ErrorCodeType,
    message: string,
    target?: string,
    recoverable = true,
  ) {
    super(`[${code}] ${message}${target ? ` (target=${target})` : ''}`);
    this.name = 'AppError';
    this.code = code;
    this.target = target;
    this.timestamp = new Date();
    this.recoverable = recoverable;
  }

  /** 是否可重试 */
  isRetryable(): boolean {
    return this.recoverable && this.code !== ErrorCode.PUBLISH_MAX_RETRIES
      && this.code !== ErrorCode.ACCOUNT_BANNED;
  }

  /** 获取错误域（用于统计） */
  domain(): string {
    return this.code.split('-')[1]; // PUB, DEV, ACC, etc.
  }
}

// ─── 错误工厂 ───────────────────────────────────────────────────

export function publishError(code: ErrorCodeType, msg: string, target?: string): AppError {
  return new AppError(code, msg, target, true);
}

export function fatalError(code: ErrorCodeType, msg: string, target?: string): AppError {
  return new AppError(code, msg, target, false);
}

// ─── 日志集成 ───────────────────────────────────────────────────

/**
 * 记录 AppError 到日志（结构化 JSON，便于 grep 和 APM 聚合）
 */
export function logAppError(err: unknown, context?: string): void {
  if (err instanceof AppError) {
    const entry = {
      code: err.code,
      domain: err.domain(),
      target: err.target,
      recoverable: err.recoverable,
      context,
      ts: err.timestamp.toISOString(),
    };
    // eslint-disable-next-line no-console
    console.error(JSON.stringify(entry), err.message);
  }
}
