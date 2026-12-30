import { and, eq, lte, sql } from 'drizzle-orm';
import { loadConfig, type GameConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { randomInt } from '../../core/random.js';
import { weekStartOf } from '../../core/time.js';
import { botProfiles, friendRequests, users, userTotals, weeklyScores } from '../../db/schema.js';
import { award } from '../leagues/economy.js';
import { playBotTurn } from '../matches/clashes.js';
import { befriend } from '../social/service.js';

/** Share of bots that look active in a given hour. */
const ACTIVE_SHARE = 0.15;

async function acceptRequests(ctx: Ctx): Promise<number> {
  const due = await ctx.db.select().from(friendRequests).where(lte(friendRequests.autoAcceptAt, ctx.now()));
  for (const request of due) {
    await ctx.db.transaction((tx) => befriend(tx, request.fromUser, request.toUser, ctx.now()));
  }
  return due.length;
}

async function takeChallenges(ctx: Ctx): Promise<number> {
  const waiting = await ctx.db.execute<{ match_id: string; user_id: string }>(sql`
    select m.id as match_id, p.user_id from matches m
    join match_players p on p.match_id = m.id and p.seat = 1
    join users u on u.id = p.user_id and u.is_bot
    where m.state = 'pending' and m.mode = 'clash'`);
  for (const row of waiting.rows) await playBotTurn(ctx, row.match_id, row.user_id);
  return waiting.rows.length;
}

/**
 * The most a bot may hold this week: its own cap, and always below the third best real player
 * of its group, so that bots never take a podium place.
 */
async function weeklyCeiling(ctx: Ctx, league: number, domainCode: string, cap: number): Promise<number> {
  const top = await ctx.db.execute<{ stars: number }>(sql`
    select s.stars from weekly_scores s
    join users u on u.id = s.user_id and not u.is_bot
    join user_totals t on t.user_id = s.user_id
    where s.week_start = ${weekStartOf(ctx.now())} and t.league = ${league} and t.domain_code = ${domainCode} and s.stars > 0
    order by s.stars desc limit 3`);
  const lowest = top.rows.at(-1)?.stars;
  return lowest === undefined ? cap : Math.min(cap, lowest - 1);
}

async function earnStars(ctx: Ctx, config: GameConfig): Promise<number> {
  const now = ctx.now();
  const bots = await ctx.db.select({ profile: botProfiles, totals: userTotals }).from(botProfiles)
    .innerJoin(users, eq(users.id, botProfiles.userId))
    .innerJoin(userTotals, eq(userTotals.userId, botProfiles.userId))
    .where(eq(users.status, 'active'));

  let active = 0;
  for (const { profile, totals } of bots) {
    if (ctx.random() >= ACTIVE_SHARE) continue;
    const amount = randomInt(ctx.random, 1, 4) * 2;
    const [score] = await ctx.db.select({ stars: weeklyScores.stars }).from(weeklyScores)
      .where(and(eq(weeklyScores.weekStart, weekStartOf(now)), eq(weeklyScores.userId, profile.userId)));
    const ceiling = await weeklyCeiling(ctx, totals.league, totals.domainCode!, profile.weeklyStarCap);
    // Bots stay in their league, so that every league keeps opponents.
    const promotion = config.leagueThresholds[totals.league + 1];
    if ((score?.stars ?? 0) + amount > ceiling || (promotion !== undefined && totals.stars + amount >= promotion)) continue;
    await ctx.db.transaction((tx) => award(tx, config, now, {
      userId: profile.userId, kind: 'stars', amount, reason: 'bot_activity',
      key: `bot:${profile.userId}:${now.toISOString().slice(0, 13)}`,
    }));
    await ctx.db.update(users).set({ lastActiveAt: now }).where(eq(users.id, profile.userId));
    active++;
  }
  return active;
}

export async function botActivity(ctx: Ctx) {
  const config = await loadConfig(ctx.db);
  return { accepted: await acceptRequests(ctx), challenges: await takeChallenges(ctx), active: await earnStars(ctx, config) };
}
