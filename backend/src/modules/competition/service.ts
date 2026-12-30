import { and, asc, eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { shuffle } from '../../core/random.js';
import { addDays, DAY_MS, startOfDoualaDay, weekStartOf } from '../../core/time.js';
import { questions, quizSessions, roundEntries, roundQuestions, rounds, users, weeklyScores } from '../../db/schema.js';
import { topPercent } from '../leagues/ranking.js';
import { totalsOf } from '../leagues/visibility.js';
import type { Language } from '../questions/delivery.js';
import * as quizRepo from '../quiz/repository.js';
import { languageOf, viewOf } from '../quiz/service.js';

const domainOf = async (ctx: Ctx, userId: string) =>
  (await ctx.db.select({ code: users.domainCode }).from(users).where(eq(users.id, userId)))[0]!.code!;

export async function currentWeek(ctx: Ctx, userId: string) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  const weekStart = weekStartOf(now);
  const domainCode = await domainOf(ctx, userId);
  const { league } = await totalsOf(ctx.db, userId);

  const rows = await ctx.db.select({
    round: rounds, entry: roundEntries, ready: roundQuestions.questionId,
  }).from(rounds)
    .leftJoin(roundEntries, and(eq(roundEntries.roundId, rounds.id), eq(roundEntries.userId, userId)))
    .leftJoin(roundQuestions, and(eq(roundQuestions.roundId, rounds.id), eq(roundQuestions.position, 0)))
    .where(and(eq(rounds.weekStart, weekStart), eq(rounds.domainCode, domainCode)))
    .orderBy(asc(rounds.number));

  const summary = async (start: string) => {
    const [score] = await ctx.db.select({ stars: weeklyScores.stars }).from(weeklyScores)
      .where(and(eq(weeklyScores.weekStart, start), eq(weeklyScores.userId, userId)));
    return {
      stars: score?.stars ?? 0,
      topPercent: await topPercent(ctx.db, { league, domainCode }, start, userId, config.competition.percentileMinActive),
    };
  };
  const previous = await summary(addDays(weekStart, -7));

  return {
    weekStart,
    closesAt: new Date(startOfDoualaDay(weekStart).getTime() + 7 * DAY_MS).toISOString(),
    serverNow: now.toISOString(),
    rounds: rows.map(({ round, entry, ready }) => ({
      id: round.id,
      number: round.number,
      opensAt: round.opensAt.toISOString(),
      state: entry ? entry.status : ready && round.opensAt <= now ? 'open' as const : 'locked' as const,
      correct: entry?.status === 'completed' ? entry.correct : null,
      stars: entry && entry.status !== 'started' ? entry.stars : null,
    })),
    ...(await summary(weekStart)),
    previousWeek: previous.stars > 0 ? previous : null,
  };
}

/** One attempt per round. Everyone gets the same questions, each in their own order. */
export async function startRound(
  ctx: Ctx, userId: string, roundId: string, input: { clientUuid: string; language?: Language },
) {
  const existing = await quizRepo.findByClientUuid(ctx.db, userId, input.clientUuid);
  if (existing?.mode === 'competition') return viewOf(ctx, existing);
  if (existing) fail('CONFLICT');

  const now = ctx.now();
  const domainCode = await domainOf(ctx, userId);
  const [round] = await ctx.db.select().from(rounds).where(eq(rounds.id, roundId));
  if (!round || round.domainCode !== domainCode) fail('NOT_FOUND');
  if (round.weekStart !== weekStartOf(now) || round.opensAt > now) fail('ROUND_LOCKED');
  const set = await ctx.db.select({ questionId: questions.id, timeLimitSec: questions.timeLimitSec })
    .from(roundQuestions).innerJoin(questions, eq(questions.id, roundQuestions.questionId))
    .where(eq(roundQuestions.roundId, roundId));
  if (set.length === 0) fail('ROUND_LOCKED');
  const language = await languageOf(ctx, userId, input.language);

  const session = await ctx.db.transaction(async (tx) => {
    // The user row serialises two simultaneous starts.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    const started = await tx.select().from(roundEntries)
      .where(and(eq(roundEntries.userId, userId), eq(roundEntries.roundId, roundId)));
    if (started.length > 0) fail('ROUND_ALREADY_STARTED');
    const [created] = await tx.insert(quizSessions).values({
      id: uuidv7(), userId, clientUuid: input.clientUuid, mode: 'competition', language,
      issued: shuffle(ctx.random, set), createdAt: now,
    }).returning();
    await tx.insert(roundEntries).values({ userId, roundId, sessionId: created!.id, createdAt: now });
    return created!;
  });
  return viewOf(ctx, session);
}
