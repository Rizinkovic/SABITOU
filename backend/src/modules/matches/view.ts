import { and, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/context.js';
import { ledger } from '../../db/schema.js';
import { type Language, questionWindow } from '../questions/delivery.js';
import type { MatchSnapshot } from './engine.js';
import { currentPosition } from './timeline.js';

async function resultFor(ctx: Ctx, snapshot: MatchSnapshot, userId: string) {
  const { match } = snapshot;
  if (match.state !== 'finished') return null;
  const paid = await ctx.db.select().from(ledger).where(and(
    eq(ledger.userId, userId), inArray(ledger.idempotencyKey, [`duel:${match.id}:${userId}`, `clash:${match.id}:${userId}`]),
  ));
  const sum = (kind: 'points' | 'stars') => paid.filter((p) => p.kind === kind).reduce((t, p) => t + p.amount, 0);
  return { winnerUserId: match.winnerId, starsAwarded: sum('stars'), pointsAwarded: sum('points') };
}

/** What one player may see. Opponents are never marked as human or computer. */
export async function matchView(ctx: Ctx, snapshot: MatchSnapshot, userId: string, language: Language) {
  const { match, seats, answers, turns } = snapshot;
  const now = ctx.now().getTime();
  const mine = turns.get(userId);
  const index = mine && match.state === 'active' ? currentPosition(mine, now) : null;
  const questions = index === null
    ? []
    : await questionWindow(ctx.db, match.issued, language, match.id, null, index, index + 2);
  return {
    id: match.id,
    mode: match.mode,
    courseCode: match.courseCode,
    state: match.state,
    live: match.live,
    serverNow: ctx.now().toISOString(),
    expiresAt: match.expiresAt.toISOString(),
    total: match.issued.length,
    current: index === null ? null : {
      index,
      opensAt: new Date(mine![index]!.openAt).toISOString(),
      closesAt: new Date(mine![index]!.closeAt).toISOString(),
      answered: answers.some((a) => a.userId === userId && a.position === index),
    },
    questions,
    players: seats.map(({ player, username, avatarId, colorId }) => {
      const given = answers.filter((a) => a.userId === player.userId);
      return {
        userId: player.userId, username: username!, avatarId, colorId,
        isMe: player.userId === userId,
        answered: given.length,
        score: given.filter((a) => a.correct).length,
        forfeited: player.forfeited,
      };
    }),
    result: await resultFor(ctx, snapshot, userId),
  };
}
