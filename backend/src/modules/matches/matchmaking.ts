import { and, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { randomInt } from '../../core/random.js';
import type { Tx } from '../../db/client.js';
import { botProfiles, courses, matchmakingQueue, users, userTotals } from '../../db/schema.js';
import { canPlayCourse } from '../catalogue/repository.js';
import { totalsOf } from '../leagues/visibility.js';
import { createDuel } from './create.js';
import * as repo from './repository.js';

/** A computer opponent of the same league, from the course's domain when possible. */
async function pickBot(tx: Tx, league: number, domainCode: string) {
  const [found] = await tx.select({ profile: botProfiles }).from(botProfiles)
    .innerJoin(users, eq(users.id, botProfiles.userId))
    .innerJoin(userTotals, eq(userTotals.userId, botProfiles.userId))
    .where(and(eq(userTotals.league, league), eq(users.status, 'active')))
    .orderBy(sql`(${userTotals.domainCode} = ${domainCode}) desc`, sql`random()`)
    .limit(1);
  return found?.profile;
}

/**
 * Joining and polling are the same call. Pairs share a course and a league; after a short random
 * wait with nobody there, a computer opponent steps in.
 */
export async function matchmake(ctx: Ctx, userId: string, courseCode: string) {
  const config = await loadConfig(ctx.db);
  const [course] = await ctx.db.select().from(courses).where(eq(courses.code, courseCode));
  const [user] = await ctx.db.select({ domainCode: users.domainCode }).from(users).where(eq(users.id, userId));
  // 1 vs 1 is played in a course of the player's own domain.
  if (!course || course.domainCode !== user!.domainCode || !(await canPlayCourse(ctx.db, userId, courseCode))) {
    fail('COURSE_NOT_AVAILABLE');
  }
  const { league } = await totalsOf(ctx.db, userId);
  const now = ctx.now();
  const reply = (matchId: string | null) =>
    ({ status: matchId ? 'matched' as const : 'waiting' as const, matchId, serverNow: now.toISOString() });

  return ctx.db.transaction(async (tx) => {
    // Pairing for one course and league happens one request at a time.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`match:${courseCode}:${league}`}))`);
    const [mine] = await tx.select().from(matchmakingQueue).where(eq(matchmakingQueue.userId, userId)).for('update');
    if (mine?.matchId) {
      await tx.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, userId));
      return reply(mine.matchId);
    }
    // If the response that announced a match was lost, announce it again.
    const running = (await repo.openMatchesOf(tx, userId, 'duel'))
      .find((m) => now.getTime() - m.match.createdAt.getTime() < config.timing.disconnectMs);
    if (running) return reply(running.match.id);

    const stillWaiting = mine && mine.courseCode === courseCode
      && now.getTime() - mine.lastPollAt.getTime() <= config.matchmaking.staleMs;
    const botAfter = stillWaiting
      ? mine.botAfter
      : new Date(now.getTime() + randomInt(ctx.random, config.matchmaking.botAfterMinMs, config.matchmaking.botAfterMaxMs));
    const entry = { userId, courseCode, league, botAfter, lastPollAt: now, matchId: null };
    await tx.insert(matchmakingQueue).values(entry)
      .onConflictDoUpdate({ target: matchmakingQueue.userId, set: entry });

    const [partner] = await tx.select().from(matchmakingQueue)
      .where(and(
        eq(matchmakingQueue.courseCode, courseCode), eq(matchmakingQueue.league, league),
        ne(matchmakingQueue.userId, userId), isNull(matchmakingQueue.matchId),
        gt(matchmakingQueue.lastPollAt, new Date(now.getTime() - config.matchmaking.staleMs)),
        sql`not exists (select 1 from blocks b where (b.blocker_id = ${userId} and b.blocked_id = ${matchmakingQueue.userId})
          or (b.blocked_id = ${userId} and b.blocker_id = ${matchmakingQueue.userId}))`,
      ))
      .limit(1).for('update', { skipLocked: true });

    const leave = () => tx.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, userId));
    if (partner) {
      const matchId = await createDuel(ctx, tx, config, { courseCode, league, userId, opponentId: partner.userId });
      await tx.update(matchmakingQueue).set({ matchId }).where(eq(matchmakingQueue.userId, partner.userId));
      await leave();
      return reply(matchId);
    }
    if (now >= botAfter) {
      const bot = await pickBot(tx, league, course.domainCode!);
      if (bot) {
        const matchId = await createDuel(ctx, tx, config, { courseCode, league, userId, opponentId: bot.userId, bot });
        await leave();
        return reply(matchId);
      }
    }
    return reply(null);
  });
}

export async function leaveMatchmaking(ctx: Ctx, userId: string): Promise<void> {
  await ctx.db.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, userId));
}
