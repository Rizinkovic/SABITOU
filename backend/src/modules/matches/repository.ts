import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { Executor, Tx } from '../../db/client.js';
import { matchAnswers, matches, matchPlayers, users } from '../../db/schema.js';

export type Match = typeof matches.$inferSelect;
export type Player = typeof matchPlayers.$inferSelect;
export type MatchAnswer = typeof matchAnswers.$inferSelect;

export const lockMatch = async (tx: Tx, id: string) =>
  (await tx.select().from(matches).where(eq(matches.id, id)).for('update'))[0];

export const playersOf = (db: Executor, matchId: string) =>
  db.select({
    player: matchPlayers, username: users.username, avatarId: users.avatarId, colorId: users.colorId, isBot: users.isBot,
  }).from(matchPlayers).innerJoin(users, eq(users.id, matchPlayers.userId))
    .where(eq(matchPlayers.matchId, matchId)).orderBy(asc(matchPlayers.seat));

export type Seat = Awaited<ReturnType<typeof playersOf>>[number];

export const answersOf = (db: Executor, matchId: string) =>
  db.select().from(matchAnswers).where(eq(matchAnswers.matchId, matchId)).orderBy(asc(matchAnswers.position));

export const updatePlayer = (db: Executor, matchId: string, userId: string, values: Partial<Player>) =>
  db.update(matchPlayers).set(values).where(and(eq(matchPlayers.matchId, matchId), eq(matchPlayers.userId, userId)));

/** Unfinished matches between two users, or all of one user's. */
export const openMatchesOf = (db: Executor, userId: string, mode: 'duel' | 'clash') =>
  db.select({ match: matches }).from(matches)
    .innerJoin(matchPlayers, eq(matchPlayers.matchId, matches.id))
    .where(and(eq(matchPlayers.userId, userId), eq(matches.mode, mode), inArray(matches.state, ['pending', 'active'])))
    .orderBy(asc(matches.createdAt));

export async function isBlockedEitherWay(db: Executor, a: string, b: string): Promise<boolean> {
  const result = await db.execute(sql`
    select 1 from blocks
    where (blocker_id = ${a} and blocked_id = ${b}) or (blocker_id = ${b} and blocked_id = ${a}) limit 1`);
  return result.rows.length > 0;
}

export const matchesNeedingAttention = (db: Executor, now: Date, createdBefore: Date) =>
  db.select({ id: matches.id }).from(matches)
    .where(or(
      and(inArray(matches.state, ['pending', 'active']), sql`${matches.expiresAt} <= ${now.toISOString()}`),
      and(eq(matches.state, 'active'), eq(matches.live, true), sql`${matches.createdAt} <= ${createdBefore.toISOString()}`),
    ))
    .limit(100);
