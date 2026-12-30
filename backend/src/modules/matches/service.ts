import { and, eq } from 'drizzle-orm';
import { type GameConfig, loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { matchAnswers } from '../../db/schema.js';
import { type Language, textsFor } from '../questions/delivery.js';
import { languageOf } from '../quiz/service.js';
import { advance, type MatchSnapshot } from './engine.js';
import * as repo from './repository.js';
import { matchView } from './view.js';

/** Allows for a little clock error on the device. */
const EARLY_MS = 500;

const seatOf = (snapshot: MatchSnapshot, userId: string) =>
  snapshot.seats.find((s) => s.player.userId === userId) ?? fail('NOT_FOUND');

/** Records that the player is present, then brings the match up to date. */
async function touch(ctx: Ctx, config: GameConfig, userId: string, matchId: string): Promise<MatchSnapshot> {
  return ctx.db.transaction(async (tx) => {
    const match = await repo.lockMatch(tx, matchId);
    const seats = match ? await repo.playersOf(tx, matchId) : [];
    const seat = seats.find((s) => s.player.userId === userId);
    if (!match || !seat) fail('NOT_FOUND');
    // A player back after too long has already forfeited, so settle before marking them present.
    const snapshot = await advance(tx, config, ctx.now(), matchId);
    await repo.updatePlayer(tx, matchId, userId, { lastSeenAt: ctx.now() });
    return snapshot;
  });
}

export async function getMatch(ctx: Ctx, userId: string, matchId: string, requested?: Language) {
  const snapshot = await touch(ctx, await loadConfig(ctx.db), userId, matchId);
  return matchView(ctx, snapshot, userId, await languageOf(ctx, userId, requested));
}

export async function answerMatch(
  ctx: Ctx, userId: string, matchId: string,
  input: { index: number; choiceId: string | null; language?: Language },
) {
  const config = await loadConfig(ctx.db);
  const language = await languageOf(ctx, userId, input.language);
  await touch(ctx, config, userId, matchId);

  const { snapshot, text, correct } = await ctx.db.transaction(async (tx) => {
    const before = await advance(tx, config, ctx.now(), matchId);
    seatOf(before, userId);
    const issued = before.match.issued[input.index];
    if (!issued) fail('VALIDATION_FAILED');
    const found = (await textsFor(tx, [issued.questionId], language)).get(issued.questionId)!;
    if (input.choiceId !== null && !found.options.some((o) => o.id === input.choiceId)) fail('VALIDATION_FAILED');

    const [stored] = await tx.select().from(matchAnswers).where(and(
      eq(matchAnswers.matchId, matchId), eq(matchAnswers.userId, userId), eq(matchAnswers.position, input.index)));
    if (stored) {
      if (stored.choiceId !== input.choiceId) fail('ALREADY_ANSWERED');
      return { snapshot: before, text: found, correct: stored.correct };
    }
    if (before.match.state !== 'active') fail('MATCH_CLOSED');
    const turn = before.turns.get(userId)?.[input.index];
    const now = ctx.now().getTime();
    if (!turn || now < turn.openAt - EARLY_MS || now > turn.closeAt + config.timing.graceMs) fail('QUESTION_NOT_OPEN');

    const right = input.choiceId === found.correctId;
    await tx.insert(matchAnswers).values({
      matchId, userId, position: input.index, choiceId: input.choiceId, correct: right,
      elapsedMs: Math.min(Math.max(now - turn.openAt, 0), issued.timeLimitSec * 1000), answeredAt: ctx.now(),
    });
    return { snapshot: await advance(tx, config, ctx.now(), matchId), text: found, correct: right };
  });

  return {
    index: input.index,
    correct,
    correctOptionId: text.correctId,
    explanation: text.explanation,
    match: await matchView(ctx, snapshot, userId, language),
  };
}
