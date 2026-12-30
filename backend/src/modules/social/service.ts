import { and, eq, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { randomInt } from '../../core/random.js';
import { DAY_MS } from '../../core/time.js';
import type { Tx } from '../../db/client.js';
import { blocks, chatMessages, friendRequests, friendships, reports, users } from '../../db/schema.js';
import { astrologicalSign, LEAGUES } from '../../domain/rules.js';
import { canSeeLeagueData, totalsOf } from '../leagues/visibility.js';
import { isBlockedEitherWay } from '../matches/repository.js';
import { enqueue } from '../notifications/outbox.js';
import { deliverDue } from '../notifications/service.js';
import { highestLevelOf } from '../users/repository.js';
import * as repo from './repository.js';
import type { reportBody } from './schema.js';

const BOT_ACCEPT_MIN_MS = 2 * 60_000;
const BOT_ACCEPT_MAX_MS = 45 * 60_000;
const RECENTLY_ACTIVE_MS = 7 * DAY_MS;

interface CardRow {
  id: string;
  username: string | null;
  avatarId: number;
  colorId: number;
  league: number;
}

const cardFor = (viewerLeague: number) => ({ id, username, avatarId, colorId, league }: CardRow) => ({
  id, username: username!, avatarId, colorId,
  league: canSeeLeagueData(viewerLeague, league) ? LEAGUES[league]! : null,
});

export async function search(ctx: Ctx, userId: string, term: string) {
  const { league } = await totalsOf(ctx.db, userId);
  return { users: (await repo.searchByUsername(ctx.db, userId, term)).map(cardFor(league)) };
}

export async function recommend(ctx: Ctx, userId: string) {
  const { league } = await totalsOf(ctx.db, userId);
  const since = new Date(ctx.now().getTime() - RECENTLY_ACTIVE_MS);
  return { users: (await repo.recommendations(ctx.db, userId, since)).map(cardFor(league)) };
}

export async function viewUser(ctx: Ctx, userId: string, targetId: string) {
  const target = await repo.findVisible(ctx.db, targetId);
  if (!target || (await isBlockedEitherWay(ctx.db, userId, targetId))) fail('NOT_FOUND');
  const viewer = await totalsOf(ctx.db, userId);

  const relationship = async () => {
    if (userId === targetId) return 'self' as const;
    if (await repo.areFriends(ctx.db, userId, targetId)) return 'friends' as const;
    const [request] = await ctx.db.select().from(friendRequests).where(or(
      and(eq(friendRequests.fromUser, userId), eq(friendRequests.toUser, targetId)),
      and(eq(friendRequests.fromUser, targetId), eq(friendRequests.toUser, userId)),
    ));
    if (!request) return 'none' as const;
    return request.fromUser === userId ? 'request_sent' as const : 'request_received' as const;
  };

  return {
    id: target.id,
    username: target.username!,
    avatarId: target.avatarId,
    colorId: target.colorId,
    relationship: await relationship(),
    details: canSeeLeagueData(viewer.league, target.league)
      ? {
          bio: target.bio,
          sign: target.birthDate ? astrologicalSign(target.birthDate) : null,
          domainCode: target.domainCode,
          league: LEAGUES[target.league]!,
          stars: target.stars,
          points: target.points,
          highestLevel: await highestLevelOf(ctx.db, targetId),
        }
      : null,
  };
}

export async function listFriends(ctx: Ctx, userId: string) {
  const { league } = await totalsOf(ctx.db, userId);
  const card = cardFor(league);
  const [friendRows, incoming, outgoing] = await Promise.all([
    repo.friendsOf(ctx.db, userId), repo.requestsOf(ctx.db, userId, 'incoming'), repo.requestsOf(ctx.db, userId, 'outgoing'),
  ]);
  const request = (row: CardRow & { requestId: string }) => ({ requestId: row.requestId, user: card(row) });
  return { friends: friendRows.map(card), incoming: incoming.map(request), outgoing: outgoing.map(request) };
}

export async function befriend(tx: Tx, a: string, b: string, now: Date): Promise<void> {
  await tx.insert(friendships).values({ ...repo.pair(a, b), createdAt: now }).onConflictDoNothing();
  await tx.delete(friendRequests).where(or(
    and(eq(friendRequests.fromUser, a), eq(friendRequests.toUser, b)),
    and(eq(friendRequests.fromUser, b), eq(friendRequests.toUser, a)),
  ));
}

export async function sendRequest(ctx: Ctx, userId: string, targetId: string) {
  const target = await repo.findVisible(ctx.db, targetId);
  // A blocked user looks like a missing one, so blocks are not revealed.
  if (!target || targetId === userId || (await isBlockedEitherWay(ctx.db, userId, targetId))) fail('NOT_FOUND');
  if (await repo.areFriends(ctx.db, userId, targetId)) fail('CONFLICT');
  const now = ctx.now();

  const status = await ctx.db.transaction(async (tx) => {
    // Locking both users in id order settles two people adding each other at once.
    for (const id of [userId, targetId].sort()) {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for('update');
    }
    const [reverse] = await tx.select().from(friendRequests)
      .where(and(eq(friendRequests.fromUser, targetId), eq(friendRequests.toUser, userId)));
    if (reverse) {
      await befriend(tx, userId, targetId, now);
      return 'friends' as const;
    }
    const autoAcceptAt = target.isBot
      ? new Date(now.getTime() + randomInt(ctx.random, BOT_ACCEPT_MIN_MS, BOT_ACCEPT_MAX_MS))
      : null;
    await tx.insert(friendRequests)
      .values({ id: uuidv7(), fromUser: userId, toUser: targetId, autoAcceptAt, createdAt: now })
      .onConflictDoNothing();
    await enqueue(tx, now, {
      userId: targetId, type: 'friend_request', data: { userId }, dedupeKey: `friend:${userId}:${targetId}`,
    });
    return 'pending' as const;
  });
  await deliverDue(ctx, targetId);
  return { status };
}

export async function acceptRequest(ctx: Ctx, userId: string, requestId: string) {
  await ctx.db.transaction(async (tx) => {
    const [request] = await tx.select().from(friendRequests)
      .where(and(eq(friendRequests.id, requestId), eq(friendRequests.toUser, userId))).for('update');
    if (!request) fail('NOT_FOUND');
    await befriend(tx, userId, request.fromUser, ctx.now());
  });
  return { status: 'friends' as const };
}

/** Declines an incoming request or withdraws an outgoing one. */
export async function removeRequest(ctx: Ctx, userId: string, requestId: string): Promise<void> {
  const removed = await ctx.db.delete(friendRequests).where(and(
    eq(friendRequests.id, requestId), or(eq(friendRequests.toUser, userId), eq(friendRequests.fromUser, userId)),
  )).returning();
  if (removed.length === 0) fail('NOT_FOUND');
}

const chatBetween = (a: string, b: string) => or(
  and(eq(chatMessages.senderId, a), eq(chatMessages.recipientId, b)),
  and(eq(chatMessages.senderId, b), eq(chatMessages.recipientId, a)),
);

async function severTies(tx: Tx, a: string, b: string): Promise<void> {
  const { userLow, userHigh } = repo.pair(a, b);
  await tx.delete(friendships).where(and(eq(friendships.userLow, userLow), eq(friendships.userHigh, userHigh)));
  await tx.delete(chatMessages).where(chatBetween(a, b));
}

export async function removeFriend(ctx: Ctx, userId: string, friendId: string): Promise<void> {
  if (!(await repo.areFriends(ctx.db, userId, friendId))) fail('NOT_FOUND');
  await ctx.db.transaction((tx) => severTies(tx, userId, friendId));
}

export async function block(ctx: Ctx, userId: string, targetId: string): Promise<void> {
  const [target] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.id, targetId));
  if (!target || targetId === userId) fail('NOT_FOUND');
  await ctx.db.transaction(async (tx) => {
    await tx.insert(blocks).values({ blockerId: userId, blockedId: targetId, createdAt: ctx.now() }).onConflictDoNothing();
    await severTies(tx, userId, targetId);
    await tx.delete(friendRequests).where(or(
      and(eq(friendRequests.fromUser, userId), eq(friendRequests.toUser, targetId)),
      and(eq(friendRequests.fromUser, targetId), eq(friendRequests.toUser, userId)),
    ));
  });
}

export async function unblock(ctx: Ctx, userId: string, targetId: string): Promise<void> {
  await ctx.db.delete(blocks).where(and(eq(blocks.blockerId, userId), eq(blocks.blockedId, targetId)));
}

export async function report(ctx: Ctx, userId: string, input: z.output<typeof reportBody>): Promise<void> {
  const [target] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.id, input.userId));
  if (!target || input.userId === userId) fail('NOT_FOUND');
  await ctx.db.insert(reports).values({
    id: uuidv7(), reporterId: userId, targetId: input.userId, reason: input.reason,
    messageText: input.messageText, createdAt: ctx.now(),
  });
}
