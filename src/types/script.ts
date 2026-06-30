/**
 * 脚本生成类型定义
 *
 * 将 _variantIndex 从 SkillMeta 上的 any 挂载改为独立类型
 * @module types/script
 * @since 2026-05-26
 */

import { SkillMeta } from '../agents/script/skill-loader';

/**
 * 脚本变体 — 同一 Skill 生成多条差异化脚本时的描述
 */
export interface ScriptVariant {
  /** 原始 Skill 元数据 */
  skill: SkillMeta;
  /** 变体索引 (0=默认角度, 1+=轮换角度) */
  variantIndex: number;
  /** 去重窗口天数 (默认7) */
  dedupWindowDays: number;
}

/**
 * 角度轮换表 — variantIndex > 0 时注入差异化指令
 */
export const ANGLE_ROTATION: readonly string[] = [
  'Gunakan SUDUT PANDANG BERBEDA. Pilih angle: tips & trik spesifik, fakta mengejutkan, atau behind-the-scenes.',
  'Gunakan SUDUT PANDANG BERBEDA. Pilih angle: cerita personal/pengalaman pribadi, perbandingan "dulu vs sekarang", atau rekomendasi listicle (top 3/5).',
  'Gunakan SUDUT PANDANG BERBEDA. Pilih angle: pertanyaan kontroversial yang mengundang komentar, tutorial step-by-step, atau mitos vs fakta.',
  'Gunakan SUDUT PANDANG BERBEDA. Pilih angle: day-in-the-life, budget challenge, atau before-after transformation.',
] as const;

/**
 * 根据 variantIndex 获取角度指令文本
 * @returns 空字符串表示使用默认角度 (index=0)
 */
export function getAngleInstruction(variantIndex: number): string {
  if (variantIndex <= 0) return '';
  const angle = ANGLE_ROTATION[(variantIndex - 1) % ANGLE_ROTATION.length];
  return `\n\nPENTING — KONTEN HARUS UNIK:\n${angle}\nCaption dan scriptText HARUS BERBEDA SIGNIFIKAN. Jangan ulangi ide yang sama.`;
}
