import { and, eq, gte, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { doualaDate, startOfDoualaDay } from '../../core/time.js';
import { events, integrityFlags, questionReports, questions, quizSessions, seenQuestions } from '../../db/schema.js';
import { cancelSession } from '../quiz/service.js';
import { flag } from './flags.js';

const FORFEITS_PER_DAY = 5;

export async function recordEvent(ctx: Ctx, userId: string, input: { type: string; sessionId?: string }) {
  if (input.type === 'app_backgrounded' && input.sessionId) await cancelSession(ctx, userId, input.sessionId);
  const now = ctx.now();
  await ctx.db.insert(events).values({
    id: uuidv7(), userId, type: `integrity_${input.type}`, data: { sessionId: input.sessionId ?? null }, createdAt: now,
  });

  const today = startOfDoualaDay(doualaDate(now));
  const [{ cancelled }] = await ctx.db.select({ cancelled: sql<number>`count(*)::int` }).from(quizSessions)
    .where(and(eq(quizSessions.userId, userId), eq(quizSessions.state, 'cancelled'), gte(quizSessions.createdAt, today))) as
    [{ cancelled: number }];
  if (cancelled < FORFEITS_PER_DAY) return;
  const flagged = await ctx.db.select({ id: integrityFlags.id }).from(integrityFlags).where(and(
    eq(integrityFlags.userId, userId), eq(integrityFlags.kind, 'repeated_forfeits'), gte(integrityFlags.createdAt, today)));
  if (flagged.length === 0) await flag(ctx.db, now, userId, 'repeated_forfeits', { cancelled });
}

/** Enough reports from different players take a question out of play until it is reviewed. */
export async function reportQuestion(ctx: Ctx, userId: string, questionId: string, reason: string): Promise<void> {
  const config = await loadConfig(ctx.db);
  // Only questions actually shown to the player can be reported.
  const [seen] = await ctx.db.select().from(seenQuestions)
    .where(and(eq(seenQuestions.userId, userId), eq(seenQuestions.questionId, questionId)));
  if (!seen) fail('NOT_FOUND');
  await ctx.db.transaction(async (tx) => {
    const added = await tx.insert(questionReports).values({ questionId, userId, reason, createdAt: ctx.now() })
      .onConflictDoNothing().returning();
    if (added.length === 0) return;
    const [updated] = await tx.update(questions).set({ reportCount: sql`${questions.reportCount} + 1` })
      .where(eq(questions.id, questionId)).returning({ reports: questions.reportCount });
    if (updated!.reports >= config.questionBank.reportQuarantine) {
      await tx.update(questions).set({ status: 'quarantined' }).where(eq(questions.id, questionId));
    }
  });
}
