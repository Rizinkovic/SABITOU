import { and, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { DAY_MS, HOUR_MS } from '../../core/time.js';
import { emailTokens, matchmakingQueue, quizSessions, rateLimits, refreshTokens, roundEntries, users } from '../../db/schema.js';
import { purgeExpired } from '../chat/service.js';
import { advance } from '../matches/engine.js';
import { matchesNeedingAttention } from '../matches/repository.js';

const ABANDONED_AFTER_MS = 2 * HOUR_MS;

export async function cleanup(ctx: Ctx) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  const ago = (ms: number) => new Date(now.getTime() - ms);

  await purgeExpired(ctx);
  await ctx.db.delete(emailTokens).where(lte(emailTokens.expiresAt, ago(DAY_MS)));
  await ctx.db.delete(refreshTokens).where(lte(refreshTokens.expiresAt, now));
  await ctx.db.delete(matchmakingQueue).where(lt(matchmakingQueue.lastPollAt, ago(HOUR_MS / 60)));
  await ctx.db.delete(rateLimits).where(lt(rateLimits.windowStart, ago(2 * DAY_MS)));

  const abandoned = await ctx.db.update(quizSessions).set({ state: 'cancelled' })
    .where(and(eq(quizSessions.state, 'active'), lt(quizSessions.createdAt, ago(ABANDONED_AFTER_MS))))
    .returning({ id: quizSessions.id });
  if (abandoned.length > 0) {
    await ctx.db.update(roundEntries).set({ status: 'forfeited' }).where(and(
      eq(roundEntries.status, 'started'), inArray(roundEntries.sessionId, abandoned.map((s) => s.id))));
  }

  const stale = await matchesNeedingAttention(ctx.db, now, ago(5 * 60_000));
  for (const { id } of stale) await ctx.db.transaction((tx) => advance(tx, config, ctx.now(), id));

  // Personal data of deleted accounts goes for good; their rows cascade from `users`.
  const purgeBefore = ago(config.account.purgeAfterDays * DAY_MS);
  await ctx.db.execute(sql`delete from email_tokens where email in
    (select email from users where status = 'deleted' and deleted_at <= ${purgeBefore.toISOString()})`);
  const purged = await ctx.db.delete(users)
    .where(and(eq(users.status, 'deleted'), lte(users.deletedAt, purgeBefore))).returning({ id: users.id });

  return { abandonedSessions: abandoned.length, matches: stale.length, purgedAccounts: purged.length };
}
