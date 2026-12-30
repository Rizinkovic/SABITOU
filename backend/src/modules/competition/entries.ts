import { and, eq } from 'drizzle-orm';
import type { GameConfig } from '../../core/config.js';
import { fail } from '../../core/errors.js';
import type { Tx } from '../../db/client.js';
import { roundEntries, rounds, type SessionResult, weeks } from '../../db/schema.js';
import { competitionStars, isPassed } from '../../domain/rules.js';
import { award } from '../leagues/economy.js';

const entryOf = (userId: string, sessionId: string) =>
  and(eq(roundEntries.userId, userId), eq(roundEntries.sessionId, sessionId));

export async function forfeitEntry(tx: Tx, userId: string, sessionId: string): Promise<void> {
  await tx.update(roundEntries).set({ status: 'forfeited', stars: 0 })
    .where(and(entryOf(userId, sessionId), eq(roundEntries.status, 'started')));
}

export async function settleCompetitionEntry(
  tx: Tx, config: GameConfig, now: Date,
  attempt: { userId: string; sessionId: string; correct: number; total: number },
): Promise<SessionResult> {
  const { userId, sessionId, correct, total } = attempt;
  const [entry] = await tx.select({ roundId: roundEntries.roundId, closesAt: weeks.closesAt })
    .from(roundEntries)
    .innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
    .innerJoin(weeks, eq(weeks.weekStart, rounds.weekStart))
    .where(entryOf(userId, sessionId));
  if (!entry || entry.closesAt <= now) fail('SESSION_CLOSED');

  const stars = competitionStars(config, correct);
  await tx.update(roundEntries).set({ status: 'completed', correct, stars }).where(entryOf(userId, sessionId));
  await award(tx, config, now, {
    userId, kind: 'stars', amount: stars, reason: 'competition_round', reference: sessionId,
    key: `round:${userId}:${entry.roundId}`,
  });
  return { correct, total, passed: isPassed(config, correct, total), pointsAwarded: 0, starsAwarded: stars };
}
