/**
 * 日志系统 — Winston 结构化日志 + 多进程 + 轮转
 * 2026-05-07 P2-1 架构加固
 * 2026-05-14 EPIPE 修复 — PM2 pipe 断裂保护 + 防递归崩溃
 *
 * 改进:
 *   - JSON格式文件日志 (可被 ELK/Loki 解析)
 *   - 控制台保持可读格式
 *   - 自动轮转 (10MB × 10个文件)
 *   - 进程名注入 (PM2多进程区分)
 *   - 性能: 异步写入, 不阻塞主线程
 *   - EPIPE 保护: PM2 pipe 断开时静默降级, 不触发递归崩溃
 */
import winston from 'winston';
import * as path from 'path';
import * as fs from 'fs';

const LOG_DIR = path.resolve(process.cwd(), 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const processName = process.env.pm_id
  ? `[${process.env.name || 'worker'}-${process.env.pm_id}]`
  : '[main]';

// ====== EPIPE 保护: 检测 stdout/stderr 是否已断开 ======
let stdoutBroken = false;
let stderrBroken = false;

function checkStdout(): boolean {
  if (stdoutBroken) return false;
  try {
    // 检测 pipe 是否还活着: 尝试写一个空操作
    if (process.stdout.writable && !process.stdout.destroyed) return true;
    stdoutBroken = true;
    return false;
  } catch {
    stdoutBroken = true;
    return false;
  }
}

function checkStderr(): boolean {
  if (stderrBroken) return false;
  try {
    if (process.stderr.writable && !process.stderr.destroyed) return true;
    stderrBroken = true;
    return false;
  } catch {
    stderrBroken = true;
    return false;
  }
}

// 控制台格式 (可读)
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'MM-DD HH:mm:ss' }),
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, process, ...meta }) => {
    const p = process || processName;
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${p} ${timestamp} ${level}: ${message}${metaStr}`;
  }),
);

// 文件格式 (JSON结构化)
const jsonFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
);

/** EPIPE 安全 Console transport — pipe 断开时静默丢弃, 不崩进程 */
class EPIPESafeConsole extends winston.transports.Console {
  log(info: any, callback?: () => void): void {
    const done = callback || (() => {});
    // error 级别走 stderr, 其他走 stdout
    const targetOk = info[Symbol.for('level')] === 'error' ? checkStderr() : checkStdout();
    if (!targetOk) {
      // pipe 已断, 静默跳过 (文件 transport 仍会正常写入)
      setImmediate(done);
      return;
    }
    try {
      (super.log as Function).call(this, info, done);
    } catch (e: any) {
      // EPIPE 等写入异常: 标记 pipe 断裂, 静默跳过
      if (e.code === 'EPIPE' || e.message?.includes('broken pipe')) {
        if (info[Symbol.for('level')] === 'error') stderrBroken = true;
        else stdoutBroken = true;
        setImmediate(done);
      } else {
        // 非 EPIPE 异常仍然抛出
        throw e;
      }
    }
  }
}

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  defaultMeta: { process: processName },
  transports: [
    // 控制台 (EPIPE安全, PM2 pipe断开时静默降级)
    new EPIPESafeConsole({
      format: consoleFormat,
      handleExceptions: false,  // 关掉 Winston 自身的异常处理, 避免递归
    }),
    // 错误日志 (JSON, 10MB×10)
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
      format: jsonFormat,
      maxsize: 10 * 1024 * 1024,
      maxFiles: 10,
      tailable: true,
    }),
    // 全量日志 (JSON, 10MB×10)
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
      format: jsonFormat,
      maxsize: 10 * 1024 * 1024,
      maxFiles: 10,
      tailable: true,
    }),
    // 行为日志单独文件 (便于审计)
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'behavior.log'),
      level: 'info',
      format: jsonFormat,
      maxsize: 20 * 1024 * 1024,
      maxFiles: 5,
      tailable: true,
    }),
  ],
  exitOnError: false,
});

// 防递归崩溃锁 — uncaughtException 中只记一次
let crashing = false;

// 未捕获异常处理 (EPIPE 安全)
process.on('uncaughtException', (err) => {
  if (crashing) return; // 已经在崩溃处理中, 防止递归
  crashing = true;

  // EPIPE 类异常不需要崩溃, 完全静默 (进程被kill时正常现象)
  if (err.message?.includes('EPIPE') || err.message?.includes('broken pipe')) {
    crashing = false;
    return;
  }

  // 其他异常: 正常记录 + 退出
  try {
    const ts = new Date().toISOString();
    const line = JSON.stringify({ level: 'error', message: `uncaughtException: ${err.message}`, stack: err.stack, process: processName, timestamp: ts }) + '\n';
    fs.appendFileSync(path.join(LOG_DIR, 'error.log'), line);
  } catch { /* 放弃 */ }
  setTimeout(() => process.exit(1), 1000);
});

process.on('unhandledRejection', (reason: any) => {
  // 也用防崩溃锁
  if (crashing) return;
  try {
    logger.error(`unhandledRejection: ${reason?.message || reason}`);
  } catch { /* EPIPE 时静默 */ }
});

export default logger;

// ====== 辅助函数 ======

/** 记录行为日志 */
export function logBehavior(data: {
  accountId: number;
  action: string;
  result: string;
  durationMs?: number;
  metadata?: Record<string, any>;
}) {
  logger.info(data.action, {
    category: 'behavior',
    accountId: data.accountId,
    action: data.action,
    result: data.result,
    durationMs: data.durationMs,
    ...data.metadata,
  });
}

/** 记录API调用 */
export function logAPI(service: string, method: string, durationMs: number, success: boolean, error?: string) {
  const level = success ? 'debug' : 'warn';
  logger.log(level, `${service}.${method}`, {
    category: 'api',
    service,
    method,
    durationMs,
    success,
    error,
  });
}
