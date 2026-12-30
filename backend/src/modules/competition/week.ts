import { and, asc, eq, lte, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { GameConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { addDays, DAY_MS, startOfDoualaDay } from '../../core/time.js';
import { domains, quizSessions, roundEntries, roundQuestions, rounds, weeks } from '../../db/schema.js';

/** Ten questions from across the domain's courses, never used in an earlier round. */
async function fillRound(ctx: Ctx, config: GameConfig, round: { id: string; domainCode: string; number: number }) {
  const bands = config.competition.roundBands;
  const band = bands[round.number - 1] ?? bands.at(-1)!;
  await ctx.db.transaction(async (tx) => {
    await tx.select().from(rounds).where(eq(rounds.id, round.id)).for('update');
    const filled = await tx.select().from(roundQuestions).where(eq(roundQuestions.roundId, round.id)).limit(1);
    if (filled.length > 0) return;
    const picked = await tx.execute<{ id: string }>(sql`
      select q.id from questions q join courses c on c.code = q.course_code
      where c.domain_code = ${round.domainCode} and c.status = 'active' and q.status = 'active' and q.band <= ${band}
        and not exists (select 1 from round_questions rq where rq.question_id = q.id)
      order by q.band desc, random() limit ${config.competition.questions}`);
    if (picked.rows.length < config.competition.questions) {
      ctx.log.warn({ domain: round.domainCode, round: round.number }, 'not enough questions for a competition round');
      return;
    }
    await tx.insert(roundQuestions).values(picked.rows.map((q, position) => ({ roundId: round.id, position, questionId: q.id })));
  });
}

/** Creates a week and its rounds if absent, and retries any round still waiting for questions. */
export async function ensureWeek(ctx: Ctx, config: GameConfig, weekStart: string): Promise<void> {
  const opensAt = startOfDoualaDay(weekStart);
  await ctx.db.insert(weeks)
    .values({ weekStart, opensAt, closesAt: new Date(opensAt.getTime() + 7 * DAY_MS) })
    .onConflictDoNothing();
  const numbers = config.competition.roundBands.map((_, i) => i + 1);
  const domainRows = await ctx.db.select().from(domains).orderBy(asc(domains.sort));
  await ctx.db.insert(rounds)
    .values(domainRows.flatMap((domain) => numbers.map((number) => ({
      id: uuidv7(), weekStart, domainCode: domain.code, number, opensAt: startOfDoualaDay(addDays(weekStart, number - 1)),
    }))))
    .onConflictDoNothing();
  for (const round of await ctx.db.select().from(rounds).where(eq(rounds.weekStart, weekStart))) {
    await fillRound(ctx, config, round);
  }
}

/** Forfeits rounds left unfinished in weeks that have ended. Safe to run repeatedly. */
export async function closeEndedWeeks(ctx: Ctx): Promise<number> {
  const now = ctx.now();
  return ctx.db.transaction(async (tx) => {
    const ended = await tx.select().from(weeks)
      .where(and(lte(weeks.closesAt, now), isNull(weeks.closedAt))).for('update', { skipLocked: true });
    for (const week of ended) {
      const open = await tx.select({ userId: roundEntries.userId, roundId: roundEntries.roundId, sessionId: roundEntries.sessionId })
        .from(roundEntries).innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
        .where(and(eq(rounds.weekStart, week.weekStart), eq(roundEntries.status, 'started')));
      for (const entry of open) {
        await tx.update(roundEntries).set({ status: 'forfeited' })
          .where(and(eq(roundEntries.userId, entry.userId), eq(roundEntries.roundId, entry.roundId)));
        await tx.update(quizSessions).set({ state: 'cancelled' }).where(eq(quizSessions.id, entry.sessionId));
      }
      await tx.update(weeks).set({ closedAt: now }).where(eq(weeks.weekStart, week.weekStart));
    }
    return ended.length;
  });
}
