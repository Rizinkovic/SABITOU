import { eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { GameConfig } from '../../core/config.js';
import { weekStartOf } from '../../core/time.js';
import type { Tx } from '../../db/client.js';
import { leagueHistory, ledger, userTotals, weeklyScores } from '../../db/schema.js';
import { leagueFor } from '../../domain/rules.js';
import { enqueue } from '../notifications/outbox.js';

export interface Award {
  userId: string;
  kind: 'points' | 'stars';
  amount: number;
  reason: string;
  reference?: string;
  /** The same key can only ever be paid once. */
  key: string;
}

/**
 * The only way totals change: the ledger row and the total move in one transaction.
 * Returns false when this award was already paid.
 */
export async function award(tx: Tx, config: GameConfig, now: Date, entry: Award): Promise<boolean> {
  if (entry.amount === 0) return false;
  const inserted = await tx.insert(ledger).values({
    id: uuidv7(), userId: entry.userId, kind: entry.kind, amount: entry.amount, reason: entry.reason,
    reference: entry.reference, idempotencyKey: entry.key, createdAt: now,
  }).onConflictDoNothing().returning({ id: ledger.id });
  if (inserted.length === 0) return false;

  const [totals] = await tx.select().from(userTotals).where(eq(userTotals.userId, entry.userId)).for('update');
  if (entry.kind === 'points') {
    await tx.update(userTotals).set({ points: totals!.points + entry.amount }).where(eq(userTotals.userId, entry.userId));
    return true;
  }

  const stars = totals!.stars + entry.amount;
  const league = leagueFor(config, stars);
  await tx.update(userTotals).set({ stars, league, starsReachedAt: now }).where(eq(userTotals.userId, entry.userId));
  await tx.insert(weeklyScores)
    .values({ weekStart: weekStartOf(now), userId: entry.userId, stars: entry.amount, reachedAt: now })
    .onConflictDoUpdate({
      target: [weeklyScores.weekStart, weeklyScores.userId],
      set: { stars: sql`${weeklyScores.stars} + ${entry.amount}`, reachedAt: now },
    });
  if (league > totals!.league) {
    await tx.insert(leagueHistory)
      .values({ id: uuidv7(), userId: entry.userId, fromLeague: totals!.league, toLeague: league, createdAt: now });
    await enqueue(tx, now, {
      userId: entry.userId, type: 'league_up', data: { league: String(league) },
      dedupeKey: `league:${entry.userId}:${league}:${now.getTime()}`,
    });
  }
  return true;
}
