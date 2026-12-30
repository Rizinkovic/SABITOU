import { uuidv7 } from 'uuidv7';
import type { GameConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { randomInt, shuffle } from '../../core/random.js';
import { HOUR_MS } from '../../core/time.js';
import type { Tx } from '../../db/client.js';
import { botProfiles, type IssuedQuestion, matches, matchPlayers, type PlannedAnswer } from '../../db/schema.js';
import { textsFor } from '../questions/delivery.js';
import { markSeen, selectQuestions } from '../questions/selection.js';

/** Higher leagues meet harder questions. */
const bandForLeague = (league: number) => Math.min(league + 1, 5);

export type BotProfile = typeof botProfiles.$inferSelect;

/** Decides a computer opponent's answers in advance, from its skill profile. */
export async function planAnswers(ctx: Ctx, tx: Tx, profile: BotProfile, issued: IssuedQuestion[]): Promise<PlannedAnswer[]> {
  const texts = await textsFor(tx, issued.map((i) => i.questionId), 'en');
  return issued.map((item) => {
    const text = texts.get(item.questionId)!;
    const right = ctx.random() * 100 < profile.accuracy;
    const wrong = shuffle(ctx.random, text.options.filter((o) => o.id !== text.correctId))[0]!;
    const delay = randomInt(ctx.random, profile.minDelayMs, profile.maxDelayMs);
    return { choiceId: right ? text.correctId : wrong.id, delayMs: Math.min(delay, item.timeLimitSec * 1000 - 300) };
  });
}

export async function createDuel(
  ctx: Ctx, tx: Tx, config: GameConfig,
  input: { courseCode: string; league: number; userId: string; opponentId: string; bot?: BotProfile },
): Promise<string> {
  const issued = await selectQuestions(ctx, tx, {
    courseCode: input.courseCode, band: bandForLeague(input.league), count: config.matchQuestions, userId: input.userId,
  });
  const now = ctx.now();
  const id = uuidv7();
  const startAt = new Date(now.getTime() + config.timing.matchStartDelayMs);
  await tx.insert(matches).values({
    id, mode: 'duel', courseCode: input.courseCode, state: 'active', live: true, issued,
    expiresAt: new Date(now.getTime() + HOUR_MS), createdAt: now,
  });
  await tx.insert(matchPlayers).values([
    { matchId: id, userId: input.userId, seat: 0, startAt, lastSeenAt: now },
    {
      matchId: id, userId: input.opponentId, seat: 1, startAt, lastSeenAt: now,
      plan: input.bot ? await planAnswers(ctx, tx, input.bot, issued) : null,
    },
  ]);
  await markSeen(tx, input.userId, issued, now);
  if (!input.bot) await markSeen(tx, input.opponentId, issued, now);
  return id;
}
