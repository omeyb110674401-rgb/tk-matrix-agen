/**
 * 通用工具函数
 */

/** 延迟等待 */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** 随机整数 [min, max] */
export const randInt = (min: number, max: number): number =>
  Math.floor(Math.random() * (max - min + 1)) + min;

/** 随机浮点 [min, max) */
export const randFloat = (min: number, max: number): number =>
  Math.random() * (max - min) + min;

/** 随机选择数组中的一个元素 */
export const randPick = <T>(arr: T[]): T =>
  arr[Math.floor(Math.random() * arr.length)];

/** 随机打乱数组 */
export const shuffle = <T>(arr: T[]): T[] => {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

/** 带抖动的随机延迟 */
export const randomDelay = (minMs: number, maxMs: number): Promise<void> =>
  sleep(randInt(minMs, maxMs));

/** 格式化日期为 YYYY-MM-DD */
export const formatDate = (date: Date): string =>
  date.toISOString().split('T')[0];

/** 格式化时间戳为印尼时区字符串 */
export const formatJakartaTime = (date: Date): string =>
  date.toLocaleString('zh-CN', { timeZone: 'Asia/Jakarta' });
