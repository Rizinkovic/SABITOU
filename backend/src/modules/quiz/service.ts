import { and, eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import { type GameConfig, loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { answers, quizSessions, users } from '../../db/schema.js';
import { bandOf, questionsPerLevel } from '../../domain/rules.js';
import { canPlayCourse } from '../catalogue/repository.js';
import { settleCompetitionEntry, forfeitEntry } from '../competition/entries.js';
import { flag } from '../integrity/flags.js';
import { type Language, questionWindow, textsFor } from '../questions/delivery.js';
import { markSeen, selectQuestions } from '../questions/selection.js';
import * as repo from './repository.js';
import type { answerBody, createSessionBody } from './schema.js';
import { settleLevel } from './scoring.js';

export type Session = typeof quizSessions.$inferSelect;

/** How many questions beyond the answered ones the client holds, so switching is instant. */
const LOOKAHEAD = 2;

export async function languageOf(ctx: Ctx, userId: string, requested?: Language): Promise<Language> {
  if (requested) return requested;
  const [user] = await ctx.db.select({ language: users.language }).from(users).where(eq(users.id, userId));
  return user!.language;
}

export async function viewOf(ctx: Ctx, session: Session) {
  return {
    sessionId: session.id,
    mode: session.mode === 'competition' ? 'competition' as const : 'quiz' as const,
    courseCode: session.courseCode,
    level: session.level,
    total: session.issued.length,
    answered: session.answeredCount,
    score: session.correctCount,
    questions: await questionWindow(
      ctx.db, session.issued, session.language, session.id, session.level,
      session.answeredCount, session.answeredCount + LOOKAHEAD,
    ),
    serverNow: ctx.now().toISOString(),
  };
}

export async function createSession(ctx: Ctx, userId: string, input: z.output<typeof createSessionBody>) {
  const existing = await repo.findByClientUuid(ctx.db, userId, input.clientUuid);
  if (existing) return viewOf(ctx, existing);

  const config = await loadConfig(ctx.db);
  const { courseCode, level } = input;
  if (!(await canPlayCourse(ctx.db, userId, courseCode))) fail('COURSE_NOT_AVAILABLE');
  if (level > (await repo.highestLevel(ctx.db, userId, courseCode)) + 1) fail('LEVEL_LOCKED');
  const language = await languageOf(ctx, userId, input.language);

  const session = await ctx.db.transaction(async (tx) => {
    const issued = await selectQuestions(ctx, tx, {
      courseCode, band: bandOf(level), count: questionsPerLevel(config, level), userId,
    });
    await repo.cancelActiveQuizzes(tx, userId);
    const [created] = await tx.insert(quizSessions).values({
      id: uuidv7(), userId, clientUuid: input.clientUuid, mode: 'quiz', courseCode, level, language, issued,
      createdAt: ctx.now(),
    }).returning();
    await markSeen(tx, userId, issued, ctx.now());
    return created!;
  });
  return viewOf(ctx, session);
}

/**
 * The timer starts when the client says the question appeared, but no earlier than the previous
 * answer and no later than a bounded pause after it. The pause is longer after a wrong answer,
 * while the explanation is being read.
 */
export function elapsedSince(
  config: GameConfig, previous: Date, previousWasRight: boolean, shownAt: Date, now: Date,
): number {
  const pause = previousWasRight ? config.timing.autoAdvanceMs : config.timing.readingPauseMs;
  const latest = Math.min(now.getTime(), previous.getTime() + pause);
  const start = Math.min(Math.max(shownAt.getTime(), previous.getTime()), latest);
  return now.getTime() - start;
}

export async function submitAnswer(ctx: Ctx, userId: string, sessionId: string, input: z.output<typeof answerBody>) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  const outcome = await ctx.db.transaction(async (tx) => {
    const session = await repo.lockOwned(tx, userId, sessionId);
    if (!session || session.mode === 'offline') fail('NOT_FOUND');
    if (session.state === 'cancelled') fail('SESSION_CLOSED');
    const issued = session.issued[input.index];
    if (!issued) fail('VALIDATION_FAILED');
    const text = (await textsFor(tx, [issued.questionId], session.language)).get(issued.questionId)!;
    if (input.choiceId !== null && !text.options.some((o) => o.id === input.choiceId)) fail('VALIDATION_FAILED');

    if (input.index < session.answeredCount) {
      // A retry after a lost response gets the same verdict; a different choice is refused.
      const [stored] = await tx.select().from(answers)
        .where(and(eq(answers.sessionId, sessionId), eq(answers.position, input.index)));
      if (stored!.choiceId !== input.choiceId) fail('ALREADY_ANSWERED');
      return { session, text, correct: stored!.correct, timedOut: stored!.timedOut, score: session.correctCount };
    }
    if (session.state !== 'active') fail('SESSION_CLOSED');
    if (input.index > session.answeredCount) fail('OUT_OF_ORDER');

    const previous = session.lastAnsweredAt ?? session.createdAt;
    const [last] = input.index === 0 ? [] : await tx.select({ correct: answers.correct }).from(answers)
      .where(and(eq(answers.sessionId, sessionId), eq(answers.position, input.index - 1)));
    const elapsedMs = elapsedSince(config, previous, last?.correct ?? true, new Date(input.shownAt), now);
    const timedOut = elapsedMs > issued.timeLimitSec * 1000 + config.timing.graceMs;
    const correct = !timedOut && input.choiceId === text.correctId;
    const score = session.correctCount + (correct ? 1 : 0);

    await tx.insert(answers).values({
      sessionId, position: input.index, questionId: issued.questionId, choiceId: input.choiceId,
      correct, timedOut, elapsedMs, createdAt: now,
    });
    await tx.update(quizSessions)
      .set({ answeredCount: input.index + 1, correctCount: score, lastAnsweredAt: now })
      .where(eq(quizSessions.id, sessionId));
    await repo.countAnswer(tx, issued.questionId, correct);
    // Measured on the server's clock alone, so the client cannot influence it.
    if (correct && now.getTime() - previous.getTime() < config.timing.minAnswerMs) {
      await flag(tx, now, userId, 'impossible_speed', { sessionId, position: input.index });
    }
    return { session, text, correct, timedOut, score };
  });

  const { session, text } = outcome;
  const [upcoming] = await questionWindow(
    ctx.db, session.issued, session.language, session.id, session.level,
    input.index + LOOKAHEAD, input.index + LOOKAHEAD + 1,
  );
  return {
    index: input.index,
    correct: outcome.correct,
    correctOptionId: text.correctId,
    explanation: text.explanation,
    timedOut: outcome.timedOut,
    score: outcome.score,
    upcoming: upcoming ?? null,
    serverNow: ctx.now().toISOString(),
  };
}

/** Repeating the call returns the stored result. */
export async function completeSession(ctx: Ctx, userId: string, sessionId: string) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  return ctx.db.transaction(async (tx) => {
    const session = await repo.lockOwned(tx, userId, sessionId);
    if (!session) fail('NOT_FOUND');
    if (session.result) return session.result;
    if (session.state !== 'active') fail('SESSION_CLOSED');
    if (session.answeredCount < session.issued.length) fail('SESSION_INCOMPLETE');

    const attempt = { userId, sessionId, correct: session.correctCount, total: session.issued.length };
    const result = session.mode === 'competition'
      ? await settleCompetitionEntry(tx, config, now, attempt)
      : await settleLevel(tx, config, now, { ...attempt, courseCode: session.courseCode!, level: session.level! });
    await tx.update(quizSessions).set({ state: 'completed', result, completedAt: now })
      .where(eq(quizSessions.id, sessionId));
    return result;
  });
}

/** Used when the player leaves the app: the level is lost, and a competition round scores nothing. */
export async function cancelSession(ctx: Ctx, userId: string, sessionId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const session = await repo.lockOwned(tx, userId, sessionId);
    if (!session) fail('NOT_FOUND');
    if (session.state !== 'active') return;
    await tx.update(quizSessions).set({ state: 'cancelled' }).where(eq(quizSessions.id, sessionId));
    if (session.mode === 'competition') await forfeitEntry(tx, userId, sessionId);
  });
}
