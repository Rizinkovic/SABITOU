import { and, asc, desc, eq, gt, isNull, max, or, sql } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';
import {
  chatMessages, consents, courseStats, devices, friendRequests, friendships, levelProgress,
  matches, matchmakingQueue, matchPlayers, refreshTokens, userCourses, users,
} from '../../db/schema.js';

export const findById = async (db: Executor, id: string) => (await db.select().from(users).where(eq(users.id, id)))[0];

export const lockById = async (db: Executor, id: string) =>
  (await db.select().from(users).where(eq(users.id, id)).for('update'))[0];

export const courseCodesOf = async (db: Executor, userId: string) =>
  (await db.select({ code: userCourses.courseCode }).from(userCourses)
    .where(eq(userCourses.userId, userId)).orderBy(asc(userCourses.courseCode))).map((r) => r.code);

export const consentKindsOf = async (db: Executor, userId: string, version: string) =>
  (await db.select({ kind: consents.kind }).from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.version, version)))).map((r) => r.kind);

export const highestLevelOf = async (db: Executor, userId: string) =>
  (await db.select({ level: max(levelProgress.highestLevel) }).from(levelProgress)
    .where(eq(levelProgress.userId, userId)))[0]?.level ?? 0;

export const usernameExists = async (db: Executor, username: string) =>
  (await db.select({ id: users.id }).from(users).where(eq(users.username, username))).length > 0;

export const activeSessions = (db: Executor, userId: string, now: Date) =>
  db.select({ id: refreshTokens.familyId, deviceName: refreshTokens.deviceName, lastUsedAt: refreshTokens.createdAt })
    .from(refreshTokens)
    .where(and(
      eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt), isNull(refreshTokens.rotatedAt),
      gt(refreshTokens.expiresAt, now),
    ))
    .orderBy(desc(refreshTokens.createdAt));

export const statsByCourse = (db: Executor, userId: string) =>
  db.select({
    courseCode: courseStats.courseCode,
    highestLevel: sql<number>`coalesce(${levelProgress.highestLevel}, 0)`,
    sessions: courseStats.sessions,
    answered: courseStats.answered,
    correct: courseStats.correct,
  }).from(courseStats)
    .leftJoin(levelProgress, and(eq(levelProgress.userId, courseStats.userId), eq(levelProgress.courseCode, courseStats.courseCode)))
    .where(eq(courseStats.userId, userId))
    .orderBy(asc(courseStats.courseCode));

export const duelRecord = async (db: Executor, userId: string) =>
  (await db.select({
    played: sql<number>`count(*)::int`,
    won: sql<number>`count(*) filter (where ${matches.winnerId} = ${userId})::int`,
  }).from(matchPlayers)
    .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
    .where(and(eq(matchPlayers.userId, userId), eq(matches.mode, 'duel'), eq(matches.state, 'finished'))))[0]!;

/** Per-day activity in Douala time. Raw answers are kept 90 days, which bounds these figures. */
export const dailyActivity = async (db: Executor, userId: string) =>
  (await db.execute<{ day: string; answered: number; ms: number }>(sql`
    select to_char(a.created_at at time zone 'Africa/Douala', 'YYYY-MM-DD') as day,
      count(*)::int as answered, coalesce(sum(a.elapsed_ms), 0)::int as ms
    from answers a join quiz_sessions s on s.id = a.session_id
    where s.user_id = ${userId}
    group by 1`)).rows;

/** Removes everything other people could still see while the account waits to be purged. */
export async function removeSocialData(db: Executor, userId: string): Promise<void> {
  await db.delete(chatMessages).where(or(eq(chatMessages.senderId, userId), eq(chatMessages.recipientId, userId)));
  await db.delete(friendships).where(or(eq(friendships.userLow, userId), eq(friendships.userHigh, userId)));
  await db.delete(friendRequests).where(or(eq(friendRequests.fromUser, userId), eq(friendRequests.toUser, userId)));
  await db.delete(devices).where(eq(devices.userId, userId));
  await db.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, userId));
}
