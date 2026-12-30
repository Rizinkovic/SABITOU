import { createHash } from 'node:crypto';
import { z } from 'zod';
import { evaluate } from './arithmetic.js';

export const OPTION_IDS = ['a', 'b', 'c', 'd'] as const;
const QUESTION_MAX = 200;
const OPTION_MAX = 80;
const EXPLANATION_MAX = 400;
/** LaTeX renders as garbage on the phone; maths must be plain Unicode. */
const MARKUP = /\\[a-zA-Z]+|\$[^$]*\$|\^\{|_\{|<\/?[a-z]+>|\*\*/;

const text = (max: number) => z.string().trim().min(1).max(max).refine((v) => !MARKUP.test(v), 'contains markup');

const side = z.object({
  text: text(QUESTION_MAX),
  options: z.array(z.object({ id: z.enum(OPTION_IDS), text: text(OPTION_MAX) })).length(4),
  explanation: text(EXPLANATION_MAX),
});

export const candidate = z.object({
  en: side,
  fr: side,
  correctId: z.enum(OPTION_IDS),
  difficulty: z.number().int().min(1).max(5),
  timeLimitSec: z.number().int(),
  calculation: z.string().nullable(),
});

export type Candidate = z.infer<typeof candidate>;

export const normalise = (value: string): string =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const contentHash = (courseCode: string, question: Candidate): string =>
  createHash('sha256').update(`${courseCode}|${normalise(question.en.text)}`).digest('hex');

/** Returns why a candidate is unusable, or null when it passes. */
export function rejectionReason(question: Candidate): string | null {
  for (const lang of ['en', 'fr'] as const) {
    const { options } = question[lang];
    if (new Set(options.map((o) => o.id)).size !== 4) return 'duplicate_option_id';
    // Compared without normalise(), which would treat "-2" and "2" as equal.
    if (new Set(options.map((o) => o.text.toLowerCase())).size !== 4) return 'duplicate_option';
  }
  if (question.calculation) {
    const expected = evaluate(question.calculation);
    const answer = question.en.options.find((o) => o.id === question.correctId)!.text;
    const stated = Number(answer.replace(/[\s,]/g, '').replace('−', '-').match(/-?\d+(?:\.\d+)?/)?.[0]);
    if (expected === null || Number.isNaN(stated)) return 'unverifiable_calculation';
    if (Math.abs(expected - stated) > Math.max(0.01, Math.abs(expected) * 0.005)) return 'wrong_calculation';
  }
  return null;
}

/** Keeps the model's time limit only when the difficulty band allows it. */
export function timeLimitFor(band: number, requested: number): number {
  const allowed = [[10], [10, 15], [15], [15], [15, 20], [20]][band - 1]!;
  return allowed.includes(requested) ? requested : allowed[0]!;
}
