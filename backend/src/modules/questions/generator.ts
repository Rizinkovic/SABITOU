import { and, desc, eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import type { GameConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { shuffle } from '../../core/random.js';
import { courseBlueprints, courses, questions, questionTexts } from '../../db/schema.js';
import { AiRateLimited, type AiRequest } from './groq.js';
import { generatorPrompt, GENERATOR_SYSTEM, VERIFIER_SYSTEM } from './prompts.js';
import { blockModel, hasQuota, recordUsage } from './quota.js';
import { type Candidate, candidate, contentHash, OPTION_IDS, rejectionReason, timeLimitFor } from './validator.js';

const SIMILARITY_LIMIT = 0.6;
const RECENT_STEMS = 20;

const verdicts = z.object({
  verdicts: z.array(z.object({
    index: z.number().int(), answerId: z.enum(OPTION_IDS), ambiguous: z.boolean(), translationOk: z.boolean(),
  })),
});

/** Strict mode needs every property required and no extras, which is what Zod objects produce. */
const jsonSchema = (schema: z.ZodType) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
};

const GENERATOR_SCHEMA = jsonSchema(z.object({ questions: z.array(candidate) }));
const VERIFIER_SCHEMA = jsonSchema(verdicts);

export interface Slot {
  courseCode: string;
  band: number;
  urgent: boolean;
}

export interface GenerationReport {
  accepted: number;
  rejected: number;
  stopped?: 'quota' | 'rate_limited';
}

async function ask(ctx: Ctx, request: AiRequest): Promise<unknown> {
  try {
    const reply = await ctx.ai(request);
    await recordUsage(ctx.db, request.model, reply.tokens, ctx.now());
    if (reply.pauseSec) await blockModel(ctx.db, request.model, reply.pauseSec, ctx.now());
    return reply.content;
  } catch (error) {
    if (error instanceof AiRateLimited) await blockModel(ctx.db, request.model, error.retryAfterSec, ctx.now());
    throw error;
  }
}

async function isDuplicate(ctx: Ctx, courseCode: string, item: Candidate): Promise<boolean> {
  const [match] = await ctx.db.select({ id: questions.id }).from(questions)
    .innerJoin(questionTexts, and(eq(questionTexts.questionId, questions.id), eq(questionTexts.lang, 'en')))
    .where(and(
      eq(questions.courseCode, courseCode),
      sql`(${questions.contentHash} = ${contentHash(courseCode, item)}
        or similarity(${questionTexts.text}, ${item.en.text}) > ${SIMILARITY_LIMIT})`,
    ))
    .limit(1);
  return match !== undefined;
}

/** Options are relabelled at random so that an option's id says nothing about its correctness. */
async function publish(ctx: Ctx, config: GameConfig, slot: Slot, item: Candidate): Promise<boolean> {
  const order = shuffle(ctx.random, OPTION_IDS);
  const relabel = new Map(order.map((oldId, i) => [oldId, OPTION_IDS[i]!]));
  return ctx.db.transaction(async (tx) => {
    const id = uuidv7();
    const inserted = await tx.insert(questions).values({
      id,
      courseCode: slot.courseCode,
      band: slot.band,
      difficulty: item.difficulty,
      timeLimitSec: timeLimitFor(slot.band, item.timeLimitSec),
      status: slot.band >= config.questionBank.reviewFromBand ? 'pending_review' : 'active',
      contentHash: contentHash(slot.courseCode, item),
      model: config.ai.generatorModel,
      createdAt: ctx.now(),
    }).onConflictDoNothing().returning({ id: questions.id });
    if (inserted.length === 0) return false;
    await tx.insert(questionTexts).values((['en', 'fr'] as const).map((lang) => ({
      questionId: id,
      lang,
      text: item[lang].text,
      options: order.map((oldId, i) => ({ id: OPTION_IDS[i]!, text: item[lang].options.find((o) => o.id === oldId)!.text })),
      correctId: relabel.get(item.correctId)!,
      explanation: item[lang].explanation,
    })));
    return true;
  });
}

/** Keeps the candidates that a second model, not told the answer, solves the same way. */
async function verify(ctx: Ctx, config: GameConfig, items: Candidate[]): Promise<Candidate[]> {
  const blind = items.map((item, index) => ({
    index,
    en: { text: item.en.text, options: item.en.options },
    fr: { text: item.fr.text, options: item.fr.options },
  }));
  const reply = verdicts.parse(await ask(ctx, {
    model: config.ai.verifierModel, system: VERIFIER_SYSTEM, user: JSON.stringify(blind),
    schemaName: 'verdicts', schema: VERIFIER_SCHEMA,
  }));
  return items.filter((item, index) => {
    const verdict = reply.verdicts.find((v) => v.index === index);
    return verdict !== undefined && verdict.answerId === item.correctId && !verdict.ambiguous && verdict.translationOk;
  });
}

/** One batch for one course and band. Only course content ever goes into a prompt. */
export async function generateBatch(ctx: Ctx, config: GameConfig, slot: Slot): Promise<GenerationReport> {
  const { generatorModel, verifierModel } = config.ai;
  for (const model of [generatorModel, verifierModel]) {
    if (!(await hasQuota(ctx.db, config, model, slot.urgent, ctx.now()))) return { accepted: 0, rejected: 0, stopped: 'quota' };
  }
  const [course] = await ctx.db.select().from(courses).where(eq(courses.code, slot.courseCode));
  const [blueprint] = await ctx.db.select().from(courseBlueprints)
    .where(and(eq(courseBlueprints.courseCode, slot.courseCode), eq(courseBlueprints.band, slot.band)));
  if (!course || !blueprint) return { accepted: 0, rejected: 0 };
  const recent = await ctx.db.select({ text: questionTexts.text }).from(questions)
    .innerJoin(questionTexts, and(eq(questionTexts.questionId, questions.id), eq(questionTexts.lang, 'en')))
    .where(and(eq(questions.courseCode, slot.courseCode), eq(questions.band, slot.band)))
    .orderBy(desc(questions.createdAt)).limit(RECENT_STEMS);

  try {
    const content = await ask(ctx, {
      model: generatorModel,
      system: GENERATOR_SYSTEM,
      user: generatorPrompt({
        course: course.nameEn, band: slot.band, topics: blueprint.topics,
        recent: recent.map((r) => r.text), count: config.questionBank.batchSize,
      }),
      schemaName: 'questions',
      schema: GENERATOR_SCHEMA,
    });
    const raw = z.object({ questions: z.array(z.unknown()) }).parse(content).questions;
    const usable: Candidate[] = [];
    for (const entry of raw) {
      const parsed = candidate.safeParse(entry);
      if (parsed.success && !rejectionReason(parsed.data) && !(await isDuplicate(ctx, slot.courseCode, parsed.data))) {
        usable.push(parsed.data);
      }
    }
    let accepted = 0;
    if (usable.length > 0) {
      for (const item of await verify(ctx, config, usable)) {
        // Checked again because two items of one batch can be near-copies of each other.
        if (!(await isDuplicate(ctx, slot.courseCode, item)) && (await publish(ctx, config, slot, item))) accepted++;
      }
    }
    return { accepted, rejected: raw.length - accepted };
  } catch (error) {
    if (error instanceof AiRateLimited) return { accepted: 0, rejected: 0, stopped: 'rate_limited' };
    throw error;
  }
}
