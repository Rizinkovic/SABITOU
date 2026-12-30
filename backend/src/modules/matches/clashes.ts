import { eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { HOUR_MS } from '../../core/time.js';
import { botProfiles, matches, matchPlayers, users } from '../../db/schema.js';
import { canPlayCourse } from '../catalogue/repository.js';
import { enqueue } from '../notifications/outbox.js';
import { deliverDue } from '../notifications/service.js';
import type { Language } from '../questions/delivery.js';
import { selectQuestions } from '../questions/selection.js';
import { languageOf } from '../quiz/service.js';
import { areFriends } from '../social/repository.js';
import { planAnswers } from './create.js';
import { advance } from './engine.js';
import * as repo from './repository.js';
import { matchView } from './view.js';

export async function challenge(ctx: Ctx, userId: string, input: { friendId: string; courseCode: string }) {
  const config = await loadConfig(ctx.db);
  const { friendId, courseCode } = input;
  if (!(await areFriends(ctx.db, userId, friendId))) fail('FORBIDDEN');
  if (!(await canPlayCourse(ctx.db, userId, courseCode))) fail('COURSE_NOT_AVAILABLE');
  const now = ctx.now();

  const matchId = await ctx.db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    // One open challenge to a friend at a time.
    for (const { match } of await repo.openMatchesOf(tx, userId, 'clash')) {
      const seats = await repo.playersOf(tx, match.id);
      if (match.expiresAt > now && seats[1]?.player.userId === friendId) return match.id;
    }
    const issued = await selectQuestions(ctx, tx, { courseCode, band: 1, count: config.matchQuestions, userId });
    const id = uuidv7();
    await tx.insert(matches).values({
      id, mode: 'clash', courseCode, state: 'pending', live: false, issued,
      expiresAt: new Date(now.getTime() + config.clash.expiryHours * HOUR_MS), createdAt: now,
    });
    await tx.insert(matchPlayers).values([
      { matchId: id, userId, seat: 0, lastSeenAt: now },
      { matchId: id, userId: friendId, seat: 1 },
    ]);
    await enqueue(tx, now, { userId: friendId, type: 'clash_invite', data: { matchId: id }, dedupeKey: `clash:${id}` });
    return id;
  });
  await deliverDue(ctx, friendId);
  const snapshot = await ctx.db.transaction((tx) => advance(tx, config, ctx.now(), matchId));
  return matchView(ctx, snapshot, userId, await languageOf(ctx, userId));
}

/**
 * "I am ready to play my turn." If the challenger is still waiting, both play together;
 * otherwise each takes their turn alone before the challenge expires.
 */
export async function accept(ctx: Ctx, userId: string, matchId: string, requested?: Language) {
  const config = await loadConfig(ctx.db);
  const language = await languageOf(ctx, userId, requested);
  const snapshot = await ctx.db.transaction(async (tx) => {
    const { match, seats } = await advance(tx, config, ctx.now(), matchId);
    const seat = seats.find((s) => s.player.userId === userId);
    const other = seats.find((s) => s.player.userId !== userId);
    if (!seat || !other || match.mode !== 'clash') fail('NOT_FOUND');
    if (match.state === 'finished' || match.state === 'expired') fail('MATCH_CLOSED');

    const now = ctx.now();
    const startAt = new Date(now.getTime() + config.timing.matchStartDelayMs);
    if (match.state === 'pending') {
      // The challenger joins the friend's turn by waiting; only the friend can accept.
      if (seat.player.seat === 0) return advance(tx, config, now, matchId);
      const lastSeen = other.player.lastSeenAt?.getTime() ?? 0;
      const live = !other.isBot && now.getTime() - lastSeen <= config.timing.disconnectMs;
      await tx.update(matches).set({ state: 'active', live }).where(eq(matches.id, matchId));
      await repo.updatePlayer(tx, matchId, userId, { startAt, lastSeenAt: now });
      if (live) await repo.updatePlayer(tx, matchId, other.player.userId, { startAt });
    } else if (!seat.player.startAt) {
      await repo.updatePlayer(tx, matchId, userId, { startAt, lastSeenAt: now });
    }
    return advance(tx, config, now, matchId);
  });
  return matchView(ctx, snapshot, userId, language);
}

export async function listClashes(ctx: Ctx, userId: string) {
  const open = (await repo.openMatchesOf(ctx.db, userId, 'clash')).filter((m) => m.match.expiresAt > ctx.now());
  const clashes = [];
  for (const { match } of open) {
    const seats = await repo.playersOf(ctx.db, match.id);
    const me = seats.find((s) => s.player.userId === userId)!;
    const other = seats.find((s) => s.player.userId !== userId);
    if (!other) continue;
    clashes.push({
      matchId: match.id,
      courseCode: match.courseCode,
      state: match.state as 'pending' | 'active',
      incoming: me.player.seat === 1,
      myTurnStarted: me.player.startAt !== null,
      opponent: {
        id: other.player.userId, username: other.username!, avatarId: other.avatarId, colorId: other.colorId,
      },
      expiresAt: match.expiresAt.toISOString(),
    });
  }
  return { clashes };
}

/** A computer-controlled friend takes up a challenge and plays its turn on its own. */
export async function playBotTurn(ctx: Ctx, matchId: string, botId: string): Promise<void> {
  const config = await loadConfig(ctx.db);
  await ctx.db.transaction(async (tx) => {
    const { match } = await advance(tx, config, ctx.now(), matchId);
    if (match.state !== 'pending') return;
    const [profile] = await tx.select().from(botProfiles).where(eq(botProfiles.userId, botId));
    if (!profile) return;
    await tx.update(matches).set({ state: 'active', live: false }).where(eq(matches.id, matchId));
    await repo.updatePlayer(tx, matchId, botId, {
      startAt: ctx.now(), plan: await planAnswers(ctx, tx, profile, match.issued),
    });
  });
}
