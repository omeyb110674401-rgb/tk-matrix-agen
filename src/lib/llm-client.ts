/**
 * 通用 LLM 客户端
 * 
 * 支持 OpenAI 兼容 API（DeepSeek / Grok / xAI 等）
 * 用于养号评论生成、脚本生成、质检等场景
 * W2D4 — 养号Agent依赖
 */
import axios, { AxiosInstance } from 'axios';
import logger from './logger';
import { sleep } from './utils';

// ============================================================
// 调用追踪
// ============================================================

export interface LLMCallRecord {
  requestId: string;
  model: string;
  durationMs: number;
  success: boolean;
  error?: string;
  tokenCount?: number;
  timestamp: Date;
}

export interface LLMStats {
  totalCalls: number;
  successCount: number;
  failCount: number;
  avgDurationMs: number;
  lastCallAt: Date | null;
  recentCalls: LLMCallRecord[];
}

// 全局统计（内存中，重启清零）
const gStats = {
  totalCalls: 0,
  successCount: 0,
  failCount: 0,
  totalDurationMs: 0,
  lastCallAt: null as Date | null,
  recentCalls: [] as LLMCallRecord[],
};

export function getLLMStats(): LLMStats {
  return {
    totalCalls: gStats.totalCalls,
    successCount: gStats.successCount,
    failCount: gStats.failCount,
    avgDurationMs: gStats.totalCalls > 0 ? Math.round(gStats.totalDurationMs / gStats.totalCalls) : 0,
    lastCallAt: gStats.lastCallAt,
    recentCalls: gStats.recentCalls.slice(-20),
  };
}

export function resetLLMStats(): void {
  gStats.totalCalls = 0;
  gStats.successCount = 0;
  gStats.failCount = 0;
  gStats.totalDurationMs = 0;
  gStats.lastCallAt = null;
  gStats.recentCalls = [];
}

function generateRequestId(): string {
  return `llm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function recordCall(record: LLMCallRecord): void {
  gStats.totalCalls++;
  gStats.totalDurationMs += record.durationMs;
  gStats.lastCallAt = new Date();
  if (record.success) {
    gStats.successCount++;
  } else {
    gStats.failCount++;
  }
  gStats.recentCalls.push(record);
  if (gStats.recentCalls.length > 100) {
    gStats.recentCalls = gStats.recentCalls.slice(-100);
  }

  // 写入 cost_logs (异步，不影响主流程)
  if (record.success && record.tokenCount) {
    const costPer1k: Record<string, number> = {
      'claude-opus': 0.015, 'claude-sonnet': 0.003, 'claude-haiku': 0.0008,
      'gpt-4o': 0.0025, 'gpt-4o-mini': 0.00015, 'gpt-5': 0.00125,
      'gpt-5.5': 0.0015, 'deepseek': 0.00014,
    };
    let rate = 0.00015; // default gpt-4o-mini rate
    for (const [k, v] of Object.entries(costPer1k)) {
      if (record.model.includes(k)) { rate = v; break; }
    }
    const costUsd = (record.tokenCount / 1000) * rate;
    try {
      const { getPool } = require('./database');
      getPool().execute(
        `INSERT INTO cost_logs (cost_type, model_name, tokens_used, api_calls, cost_usd, detail, created_at)
         VALUES ('token', ?, ?, 1, ?, ?, NOW())`,
        [record.model, record.tokenCount, parseFloat(costUsd.toFixed(6)), `requestId:${record.requestId}`]
      ).catch((e: any) => logger.warn(`[LLMClient] cost_logs execute失败: ${e.message}`));
    } catch { logger.warn(`[LLMClient] cost_logs写入失败 model=${record.model}`); /* cost_logs 写入失败不影响主流程 */ }
  }
}

export interface LLMConfig {
  /** API Base URL */
  baseUrl: string;
  /** API Key */
  apiKey: string;
  /** 模型名称 */
  model: string;
  /** 超时毫秒 */
  timeoutMs?: number;
  /** 最大 token */
  maxTokens?: number;
  /** 温度 */
  temperature?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** 预置配置 */
export const LLM_PRESETS = {
  deepseek: (): LLMConfig => ({
    baseUrl: 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    model: 'deepseek-chat',
    timeoutMs: 30000,
    maxTokens: 512,
    temperature: 0.7,
  }),
  grok: (): LLMConfig => ({
    baseUrl: process.env.GROK_BASE_URL || 'https://api.x.ai/v1',
    apiKey: process.env.GROK_API_KEY || '',
    model: 'grok-3-mini',
    timeoutMs: 30000,
    maxTokens: 512,
    temperature: 0.8,
  }),
  deepseekV4: (): LLMConfig => ({
    baseUrl: 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    model: 'deepseek-v4-pro',
    timeoutMs: 60000,
    maxTokens: 1024,
    temperature: 0.7,
  }),
  grok3: (): LLMConfig => ({
    baseUrl: process.env.GROK_BASE_URL || 'https://api.x.ai/v1',
    apiKey: process.env.GROK_API_KEY || '',
    model: 'grok-3',
    timeoutMs: 60000,
    maxTokens: 2048,
    temperature: 0.8,
  }),
  grok3Mini: (): LLMConfig => ({
    baseUrl: process.env.GROK_BASE_URL || 'https://api.x.ai/v1',
    apiKey: process.env.GROK_API_KEY || '',
    model: 'grok-3-mini',
    timeoutMs: 30000,
    maxTokens: 512,
    temperature: 0.7,
  }),
  /** V3模型层: Claude Opus 4.6 (newapi / 兼容 OpenAI 协议) */
  claudeOpus: (): LLMConfig => ({
    baseUrl: process.env.CLAUDE_BASE_URL || 'https://api.anthropic.com/v1',
    apiKey: process.env.CLAUDE_API_KEY || '',
    model: process.env.CLAUDE_MODEL || 'claude-opus-4-20250514',
    timeoutMs: 60000,
    maxTokens: 4096,
    temperature: 0.7,
  }),
  /** V3模型层: GPT-4o-mini (OpenAI 协议) */
  gpt4oMini: (): LLMConfig => ({
    baseUrl: process.env.GPT4O_BASE_URL || 'https://api.openai.com/v1',
    apiKey: process.env.GPT4O_API_KEY || '',
    model: process.env.GPT4O_MODEL || 'gpt-4o-mini',
    timeoutMs: 30000,
    maxTokens: 1024,
    temperature: 0.7,
  }),
  /** V3模型层: GPT-4o-mini 批量标题生成 */
  gpt4oMiniBatch: (): LLMConfig => ({
    baseUrl: process.env.GPT4O_BASE_URL || 'https://api.openai.com/v1',
    apiKey: process.env.GPT4O_API_KEY || '',
    model: process.env.GPT4O_MODEL || 'gpt-4o-mini',
    timeoutMs: 30000,
    maxTokens: 2048,
    temperature: 0.9,
  }),
  /** V3模型层: Qwen3.6-Plus (百炼 Coding Plan) */
  qwen36: (): LLMConfig => ({
    baseUrl: process.env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || '',
    model: 'qwen3.6-plus',
    timeoutMs: 60000,
    maxTokens: 2048,
    temperature: 0.7,
  }),
  /** xiaoma.best 中转站 — Claude Opus 4.7 (主力) */
  xiaomaClaude: (): LLMConfig => ({
    baseUrl: process.env.XIAOMA_BASE_URL || 'https://xiaoma.best/v1',
    apiKey: process.env.XIAOMA_API_KEY || '',
    model: process.env.XIAOMA_CLAUDE_MODEL || 'claude-opus-4-7-latest',
    timeoutMs: 120000,
    maxTokens: 4096,
    temperature: 0.7,
  }),
  /** xiaoma.best 中转站 — GPT-4o-mini (轻量任务) */
  xiaomaGpt4oMini: (): LLMConfig => ({
    baseUrl: process.env.XIAOMA_BASE_URL || 'https://xiaoma.best/v1',
    apiKey: process.env.XIAOMA_API_KEY || '',
    model: 'gpt-4o-mini',
    timeoutMs: 30000,
    maxTokens: 1024,
    temperature: 0.7,
  }),
  /** xiaoma.best 中转站 — GPT-5.5 Codex Max (强推理) */
  xiaomaGpt55: (): LLMConfig => ({
    baseUrl: process.env.XIAOMA_BASE_URL || 'https://xiaoma.best/v1',
    apiKey: process.env.XIAOMA_API_KEY || '',
    model: 'gpt-5.5-codex-max',
    timeoutMs: 120000,
    maxTokens: 4096,
    temperature: 0.7,
  }),
};

/** 模型选择器：按优先级获取可用模型 */
export function pickBestAvailableModel(): keyof typeof LLM_PRESETS {
  if (process.env.XIAOMA_API_KEY) return 'xiaomaClaude';
  if (process.env.DEEPSEEK_API_KEY) return 'deepseekV4';
  if (process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY) return 'qwen36';
  if (process.env.CLAUDE_API_KEY) return 'claudeOpus';
  if (process.env.GPT4O_API_KEY) return 'gpt4oMini';
  if (process.env.GROK_API_KEY) return 'grok3Mini';
  return 'xiaomaClaude'; // fallback (会报错提示缺Key)
}

/** 获取所有已配置的模型 */
export function listConfiguredModels(): { name: string; hasKey: boolean }[] {
  const xiaoma = !!process.env.XIAOMA_API_KEY;
  return [
    { name: 'Claude Opus 4.7 (xiaoma)', hasKey: xiaoma },
    { name: 'GPT-5.5 Codex (xiaoma)', hasKey: xiaoma },
    { name: 'GPT-4o-mini (xiaoma)', hasKey: xiaoma },
    { name: 'DeepSeek V4', hasKey: !!process.env.DEEPSEEK_API_KEY },
    { name: 'Qwen 3.6 Plus', hasKey: !!(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY) },
    { name: 'Claude Opus 4.6', hasKey: !!process.env.CLAUDE_API_KEY },
    { name: 'GPT-4o-mini', hasKey: !!process.env.GPT4O_API_KEY },
    { name: 'Grok 3', hasKey: !!process.env.GROK_API_KEY },
    { name: 'Grok 3 Mini', hasKey: !!process.env.GROK_API_KEY },
  ];
}

export class LLMClient {
  private config: LLMConfig;
  private client: AxiosInstance;

  constructor(config?: Partial<LLMConfig>) {
    // 默认使用最佳可用模型
    const bestModel = pickBestAvailableModel();
    this.config = { ...LLM_PRESETS[bestModel](), ...config };
    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeoutMs || 30000,
      proxy: false,  // 直连，不走系统代理
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
    });
  }

  /**
   * 单轮对话
   */
  async chat(messages: ChatMessage[]): Promise<string> {
    const requestId = generateRequestId();
    const start = Date.now();
    try {
      const response = await this.client.post('/chat/completions', {
        model: this.config.model,
        messages,
        max_tokens: this.config.maxTokens || 512,
        temperature: this.config.temperature || 0.7,
      });

      const content = response.data?.choices?.[0]?.message?.content || '';
      const usage = response.data?.usage;
      const durationMs = Date.now() - start;
      recordCall({ requestId, model: this.config.model, durationMs, success: true, tokenCount: usage?.total_tokens, timestamp: new Date() });
      logger.debug(`[LLM] ${requestId} ${this.config.model} ${durationMs}ms tokens=${usage?.total_tokens || '?'} ✅`);
      return content.trim();
    } catch (err: any) {
      const durationMs = Date.now() - start;
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || err.message;
      recordCall({ requestId, model: this.config.model, durationMs, success: false, error: `${status}: ${msg}`, timestamp: new Date() });
      logger.error(`[LLM] ${requestId} ${this.config.model} ${durationMs}ms ❌ ${status}: ${msg}`);

      if (status === 429 || status === 503) {
        logger.info(`[LLM] ${requestId} 限流，2秒后重试...`);
        await sleep(2000);
        const retryStart = Date.now();
        try {
          const retry = await this.client.post('/chat/completions', {
            model: this.config.model,
            messages,
            max_tokens: this.config.maxTokens || 512,
            temperature: this.config.temperature || 0.7,
          });
          const retryMs = Date.now() - retryStart;
          recordCall({ requestId: `${requestId}_retry`, model: this.config.model, durationMs: retryMs, success: true, timestamp: new Date() });
          return retry.data?.choices?.[0]?.message?.content?.trim() || '';
        } catch (retryErr: any) {
          const retryMs = Date.now() - retryStart;
          recordCall({ requestId: `${requestId}_retry`, model: this.config.model, durationMs: retryMs, success: false, error: retryErr.message, timestamp: new Date() });
          throw new Error(`LLM retry failed: ${retryErr.message}`);
        }
      }
      throw err;
    }
  }

  async quickChat(systemPrompt: string, userMessage: string): Promise<string> {
    return this.chat([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ]);
  }

  async chatJSON<T = any>(messages: ChatMessage[]): Promise<T> {
    const requestId = generateRequestId();
    const start = Date.now();
    try {
      const response = await this.client.post('/chat/completions', {
        model: this.config.model,
        messages: [
          { role: 'system', content: 'You must respond with valid JSON only, no markdown, no explanation.' },
          ...messages,
        ],
        max_tokens: this.config.maxTokens || 512,
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const content = response.data?.choices?.[0]?.message?.content || '{}';
      const usage = response.data?.usage;
      const durationMs = Date.now() - start;
      recordCall({ requestId, model: this.config.model, durationMs, success: true, tokenCount: usage?.total_tokens, timestamp: new Date() });
      logger.debug(`[LLM] ${requestId} ${this.config.model} ${durationMs}ms tokens=${usage?.total_tokens || '?'} ✅`);
      const cleaned = content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      return JSON.parse(cleaned) as T;
    } catch (err: any) {
      const durationMs = Date.now() - start;
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || err.message;
      recordCall({ requestId, model: this.config.model, durationMs, success: false, error: `${status}: ${msg}`, timestamp: new Date() });
      logger.error(`[LLM] ${requestId} ${this.config.model} ${durationMs}ms ❌ ${status}: ${msg}`);
      throw err;
    }
  }

}

// 单例导出
let defaultClient: LLMClient | null = null;

export function getLLMClient(config?: Partial<LLMConfig>): LLMClient {
  if (config) {
    // 传入 config 时创建新实例，不覆盖 defaultClient
    return new LLMClient(config);
  }
  // 无参数时返回单例
  if (!defaultClient) {
    defaultClient = new LLMClient();
  }
  return defaultClient;
}

// ============================================================
// D-3: 多模型降级链
// ============================================================

/**
 * 降级链配置: 主模型失败时按顺序尝试备用模型
 *
 * 使用方式:
 *   const chain = new FallbackLLMClient([
 *     LLM_PRESETS.xiaomaClaude(),
 *     LLM_PRESETS.deepseekV4(),
 *     LLM_PRESETS.xiaomaGpt4oMini(),
 *   ]);
 *   const result = await chain.chat(messages);
 *
 * 行为:
 *   1. 先尝试主模型 (index 0)
 *   2. 失败 → 自动切换到次模型
 *   3. 全部失败 → 抛出错误
 *   4. 记录每次切换的日志和统计
 */
export interface FallbackStep {
  model: string;
  success: boolean;
  durationMs: number;
  error?: string;
}

export interface FallbackResult {
  content: string;
  finalModel: string;
  steps: FallbackStep[];
  totalRetries: number;
  totalDurationMs: number;
}

export class FallbackLLMClient {
  private chain: LLMConfig[];
  private retry429 = true;

  constructor(chain: LLMConfig[], retry429: boolean = true) {
    this.chain = chain;
    this.retry429 = retry429;
    if (chain.length === 0) throw new Error('[FallbackLLM] 降级链为空');
    logger.info(`[FallbackLLM] 降级链: ${chain.map(c => c.model).join(' → ')}`);
  }

  /**
   * 带降级的聊天请求
   */
  async chat(messages: ChatMessage[]): Promise<FallbackResult> {
    const steps: FallbackStep[] = [];
    const t0 = Date.now();

    for (let i = 0; i < this.chain.length; i++) {
      const config = this.chain[i];
      const stepStart = Date.now();

      try {
        const llm = new LLMClient(config);
        // 非最后一个模型: 用更短超时快速降级
        if (i < this.chain.length - 1) {
          llm['config'].timeoutMs = Math.min(config.timeoutMs || 30000, 15000);
        }

        const content = await llm.chat(messages);
        steps.push({ model: config.model, success: true, durationMs: Date.now() - stepStart });

        if (i > 0) {
          logger.warn(`[FallbackLLM] 降级成功: ${this.chain[0].model} → ${config.model} (第${i}次切换)`);
        }

        return {
          content,
          finalModel: config.model,
          steps,
          totalRetries: i,
          totalDurationMs: Date.now() - t0,
        };
      } catch (e: any) {
        const dur = Date.now() - stepStart;
        steps.push({ model: config.model, success: false, durationMs: dur, error: e.message });
        logger.warn(`[FallbackLLM] ${config.model} 失败 (${dur}ms): ${e.message}`);

        if (i < this.chain.length - 1) {
          // 切换前短暂冷却 (防止下游限流)
          await new Promise(r => setTimeout(r, 500));
        }
      }
    }

    // 全部失败
    const totalDurationMs = Date.now() - t0;
    const allModels = steps.map(s => s.model).join(', ');
    logger.error(`[FallbackLLM] 全部模型失败: ${allModels} (${totalDurationMs}ms)`);

    throw new Error(
      `降级链全部失败: ${steps.map(s => `${s.model}(${s.error})`).join(' → ')}`
    );
  }

  /**
   * 快捷对话
   */
  async quickChat(systemPrompt: string, userMessage: string): Promise<FallbackResult> {
    return this.chat([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ]);
  }

  /**
   * JSON 对话
   */
  async chatJSON<T = any>(messages: ChatMessage[]): Promise<T & { _fallback: FallbackResult }> {
    const result = await this.chat([
      { role: 'system', content: 'You must respond with valid JSON only, no markdown, no explanation.' },
      ...messages,
    ]);
    try {
      const cleaned = result.content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned) as T & { _fallback: FallbackResult };
      parsed._fallback = result;
      return parsed;
    } catch (e: any) {
      throw new Error(`JSON解析失败: ${e.message}. content=${result.content.substring(0, 100)}`);
    }
  }
}

/**
 * 获取默认降级链 (Claude Opus 4.7 → DeepSeek V4 → GPT-4o-mini)
 */
export function getDefaultFallbackChain(): FallbackLLMClient {
  const chain: LLMConfig[] = [];

  // 主: Claude Opus 4.7 (xiaoma)
  if (process.env.XIAOMA_API_KEY) {
    chain.push(LLM_PRESETS.xiaomaClaude());
  }

  // 次: DeepSeek V4
  if (process.env.DEEPSEEK_API_KEY) {
    chain.push(LLM_PRESETS.deepseekV4());
  }

  // 三: GPT-4o-mini (xiaoma)
  if (process.env.XIAOMA_API_KEY) {
    chain.push(LLM_PRESETS.xiaomaGpt4oMini());
  }

  // 兜底: Qwen 3.6
  if (process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY) {
    chain.push(LLM_PRESETS.qwen36());
  }

  if (chain.length === 0) {
    // 无可用Key也创建(会报错, 但不崩)
    chain.push(LLM_PRESETS.xiaomaClaude());
  }

  return new FallbackLLMClient(chain);
}
