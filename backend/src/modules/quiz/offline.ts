import { eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import { type GameConfig, loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { AppError, fail } from '../../core/errors.js';
import { DAY_MS } from '../../core/time.js';
import { answers, quizSessions, users } from '../../db/schema.js';
import { bandOf, questionsPerLevel } from '../../domain/rules.js';
import { canPlayCourse } from '../catalogue/repository.js';
import { flag } from '../integrity/flags.js';
import { type Language, textsFor, toQuestion } from '../questions/delivery.js';
import { markSeen, selectQuestions } from '../questions/selection.js';
import { type PackClaims, readPack, signPack } from './pack-token.js';
import * as repo from './repository.js';
import type { syncBody } from './schema.js';
import { settleLevel } from './scoring.js';
import { languageOf } from './service.js';

const CLOCK_SKEW_MS = 60_000;

const epochOf = async (ctx: Ctx, userId: string) =>
  (await ctx.db.select({ epoch: users.progressEpoch }).from(users).where(eq(users.id, userId)))[0]!.epoch;

/** Questions with their answers for the next few levels, for playing without a connection. */
export async function buildPacks(ctx: Ctx, userId: string, courseCode: string, requested?: Language) {
  const config = await loadConfig(ctx.db);
  if (!(await canPlayCourse(ctx.db, userId, courseCode))) fail('COURSE_NOT_AVAILABLE');
  const language = await languageOf(ctx, userId, requested);
  const epoch = await epochOf(ctx, userId);
  const highest = await repo.highestLevel(ctx.db, userId, courseCode);
  const issuedAt = ctx.now().getTime();
  const expiresAt = issuedAt + config.offline.packDays * DAY_MS;

  const packs = [];
  const used: string[] = [];
  for (let level = highest + 1; level <= highest + config.offline.packLevels; level++) {
    let issued;
    try {
      issued = await selectQuestions(ctx, ctx.db, {
        courseCode, band: bandOf(level), count: questionsPerLevel(config, level), userId, exclude: used,
      });
    } catch (error) {
      // Some packs are better than none when the bank runs short further ahead.
      if (error instanceof AppError && error.code === 'NOT_ENOUGH_QUESTIONS' && packs.length > 0) break;
      throw error;
    }
    used.push(...issued.map((i) => i.questionId));
    await markSeen(ctx.db, userId, issued, ctx.now());
    const texts = await textsFor(ctx.db, issued.map((i) => i.questionId), language);
    const claims: PackClaims = {
      userId, epoch, courseCode, level, language, issuedAt, expiresAt,
      questions: issued.map((i) => [i.questionId, i.timeLimitSec]),
    };
    packs.push({
      courseCode,
      level,
      language,
      expiresAt: new Date(expiresAt).toISOString(),
      token: signPack(claims, ctx.env.PACK_SIGNING_KEY),
      questions: issued.map((item) => {
        const text = texts.get(item.questionId)!;
        return {
          ...toQuestion(item, text, level, userId), correctOptionId: text.correctId, explanation: text.explanation,
        };
      }),
    });
  }
  return { packs };
}

type Attempt = z.output<typeof syncBody>['attempts'][number];

/** Rejects what a real play could not produce. Offline data is untrusted, hence points only. */
function checkPlausible(config: GameConfig, claims: PackClaims, attempt: Attempt, now: number): void {
  const completedAt = Date.parse(attempt.completedAt);
  if (attempt.answers.length !== claims.questions.length
    || attempt.answers.some((a, i) => a.questionId !== claims.questions[i]![0])) fail('PACK_INVALID');
  const playedMs = attempt.answers.reduce((sum, a) => sum + a.elapsedMs, 0);
  if (completedAt > now + CLOCK_SKEW_MS
    || completedAt - playedMs < claims.issuedAt - CLOCK_SKEW_MS
    || attempt.answers.some((a) => a.choiceId !== null && a.elapsedMs < config.timing.minAnswerMs)) {
    fail('IMPLAUSIBLE_ATTEMPT');
  }
}

async function applyAttempt(ctx: Ctx, config: GameConfig, userId: string, attempt: Attempt) {
  const replay = await repo.findByClientUuid(ctx.db, userId, attempt.clientUuid);
  if (replay) return replay.result ?? fail('CONFLICT');

  const claims = readPack(attempt.packToken, ctx.env.PACK_SIGNING_KEY);
  if (claims.userId !== userId || claims.epoch !== (await epochOf(ctx, userId))) fail('PACK_INVALID');
  const now = ctx.now();
  if (now.getTime() > claims.expiresAt) fail('PACK_EXPIRED');
  checkPlausible(config, claims, attempt, now.getTime());
  const texts = await textsFor(ctx.db, claims.questions.map(([id]) => id), claims.language);
  // A question withdrawn and deleted since the download cannot be graded.
  if (texts.size !== claims.questions.length) fail('PACK_INVALID');

  const graded = attempt.answers.map((answer, position) => {
    const timeLimitSec = claims.questions[position]![1];
    const timedOut = answer.elapsedMs > timeLimitSec * 1000 + config.timing.graceMs;
    return {
      ...answer, position, timedOut,
      correct: !timedOut && answer.choiceId === texts.get(answer.questionId)!.correctId,
    };
  });
  const correct = graded.filter((g) => g.correct).length;
  const sessionId = uuidv7();

  return ctx.db.transaction(async (tx) => {
    await tx.insert(quizSessions).values({
      id: sessionId, userId, clientUuid: attempt.clientUuid, mode: 'offline', courseCode: claims.courseCode,
      level: claims.level, language: claims.language, state: 'completed',
      issued: claims.questions.map(([questionId, timeLimitSec]) => ({ questionId, timeLimitSec })),
      answeredCount: graded.length, correctCount: correct, createdAt: now, completedAt: now,
    });
    await tx.insert(answers).values(graded.map((g) => ({
      sessionId, position: g.position, questionId: g.questionId, choiceId: g.choiceId,
      correct: g.correct, timedOut: g.timedOut, elapsedMs: g.elapsedMs, createdAt: now,
    })));
    const result = await settleLevel(tx, config, now, {
      userId, sessionId, courseCode: claims.courseCode, level: claims.level, correct, total: graded.length,
    });
    await tx.update(quizSessions).set({ result }).where(eq(quizSessions.id, sessionId));
    return result;
  });
}

/** Attempts are applied one by one, lowest level first, so one bad entry does not block the rest. */
export async function sync(ctx: Ctx, userId: string, input: z.output<typeof syncBody>) {
  const config = await loadConfig(ctx.db);
  const levelOf = (attempt: Attempt) => {
    try {
      return readPack(attempt.packToken, ctx.env.PACK_SIGNING_KEY).level;
    } catch {
      return 0;
    }
  };
  const results = [];
  for (const attempt of [...input.attempts].sort((a, b) => levelOf(a) - levelOf(b))) {
    const { clientUuid } = attempt;
    try {
      const result = await applyAttempt(ctx, config, userId, attempt);
      results.push({ clientUuid, status: 'accepted' as const, code: null, result });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      if (error.code === 'IMPLAUSIBLE_ATTEMPT') {
        await flag(ctx.db, ctx.now(), userId, 'impossible_speed', { clientUuid });
      }
      results.push({ clientUuid, status: 'rejected' as const, code: error.code, result: null });
    }
  }
  return { results };
}
