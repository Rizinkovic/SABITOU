import { and, eq, inArray } from 'drizzle-orm';
import { sha256 } from '../../core/crypto.js';
import type { Executor } from '../../db/client.js';
import { type IssuedQuestion, questionTexts } from '../../db/schema.js';

export type Language = 'en' | 'fr';
export type QuestionText = typeof questionTexts.$inferSelect;

export async function textsFor(db: Executor, ids: string[], lang: Language): Promise<Map<string, QuestionText>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select().from(questionTexts)
    .where(and(inArray(questionTexts.questionId, ids), eq(questionTexts.lang, lang)));
  return new Map(rows.map((r) => [r.questionId, r]));
}

/** A stable shuffle per delivery: the same session always shows the same order. */
export const orderOptions = <T extends { id: string }>(options: T[], seed: string): T[] =>
  [...options].sort((a, b) => sha256(seed + a.id).localeCompare(sha256(seed + b.id)));

export function toQuestion(issued: IssuedQuestion, text: QuestionText, level: number | null, seed: string) {
  return {
    id: issued.questionId,
    type: 'MCQ' as const,
    text: text.text,
    options: orderOptions(text.options, seed + issued.questionId),
    timeLimitSec: issued.timeLimitSec,
    level,
  };
}

/** Questions at positions [from, to) in the order issued. */
export async function questionWindow(
  db: Executor, issued: IssuedQuestion[], lang: Language, seed: string, level: number | null, from: number, to: number,
) {
  const slice = issued.slice(from, to);
  const texts = await textsFor(db, slice.map((i) => i.questionId), lang);
  return slice.map((item) => toQuestion(item, texts.get(item.questionId)!, level, seed));
}
