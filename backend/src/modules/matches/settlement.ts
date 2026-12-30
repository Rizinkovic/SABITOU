import { and, eq, gte, sql } from 'drizzle-orm';
import type { GameConfig } from '../../core/config.js';
import { doualaDate, startOfDoualaDay } from '../../core/time.js';
import type { Tx } from '../../db/client.js';
import { ledger, matches, userTotals } from '../../db/schema.js';
import { flag } from '../integrity/flags.js';
import { award } from '../leagues/economy.js';
import * as repo from './repository.js';

export interface Standing {
  userId: string;
  isBot: boolean;
  forfeited: boolean;
  score: number;
  totalMs: number;
}

/** A forfeit loses; otherwise more correct answers win, then the lower total time. */
export function winnerOf([a, b]: [Standing, Standing]): string | null {
  if (a.forfeited || b.forfeited) return a.forfeited === b.forfeited ? null : a.forfeited ? b.userId : a.userId;
  if (a.score !== b.score) return a.score > b.score ? a.userId : b.userId;
  if (a.totalMs !== b.totalMs) return a.totalMs < b.totalMs ? a.userId : b.userId;
  return null;
}

/** Rewards of this reason paid to the user today, in total and involving one opponent. */
async function paidToday(tx: Tx, now: Date, userId: string, reason: string, opponentId: string) {
  // The lock makes two matches finishing together count each other.
  await tx.select().from(userTotals).where(eq(userTotals.userId, userId)).for('update');
  const [counts] = await tx.select({
    total: sql<number>`count(*)::int`,
    withOpponent: sql<number>`count(*) filter (where ${ledger.reference} = ${opponentId})::int`,
  }).from(ledger).where(and(
    eq(ledger.userId, userId), eq(ledger.reason, reason), gte(ledger.createdAt, startOfDoualaDay(doualaDate(now))),
  ));
  return counts!;
}

async function reward(tx: Tx, config: GameConfig, now: Date, match: repo.Match, me: Standing, opponent: Standing, won: boolean) {
  if (me.isBot || me.forfeited) return;
  if (match.mode === 'duel') {
    if (!won) return;
    const paid = await paidToday(tx, now, me.userId, 'duel_win', opponent.userId);
    if (paid.withOpponent >= config.duel.dailyStarredWinsPerOpponent) {
      await flag(tx, now, me.userId, 'repeated_opponent', { opponentId: opponent.userId });
      return;
    }
    if (paid.total >= config.duel.dailyStarredWins) return;
    await award(tx, config, now, {
      userId: me.userId, kind: 'stars', amount: config.duel.winStars, reason: 'duel_win',
      reference: opponent.userId, key: `duel:${match.id}:${me.userId}`,
    });
    return;
  }
  const paid = await paidToday(tx, now, me.userId, 'clash', opponent.userId);
  if (paid.withOpponent >= config.clash.dailyPointClashesPerFriend) return;
  await award(tx, config, now, {
    userId: me.userId, kind: 'points', amount: me.score * config.clash.pointsPerCorrect, reason: 'clash',
    reference: opponent.userId, key: `clash:${match.id}:${me.userId}`,
  });
}

/** Closes a match and pays out. The caller holds the match lock. */
export async function settle(tx: Tx, config: GameConfig, now: Date, match: repo.Match, standings: [Standing, Standing]) {
  const winnerId = winnerOf(standings);
  await tx.update(matches).set({ state: 'finished', winnerId, finishedAt: now }).where(eq(matches.id, match.id));
  for (const standing of standings) {
    await repo.updatePlayer(tx, match.id, standing.userId, {
      score: standing.score, totalMs: standing.totalMs, forfeited: standing.forfeited,
    });
  }
  const [a, b] = standings;
  await reward(tx, config, now, match, a, b, winnerId === a.userId);
  await reward(tx, config, now, match, b, a, winnerId === b.userId);
}
