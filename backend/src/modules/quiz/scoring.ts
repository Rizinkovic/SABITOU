import { eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { GameConfig } from '../../core/config.js';
import { fail } from '../../core/errors.js';
import type { Tx } from '../../db/client.js';
import { events, type SessionResult, users } from '../../db/schema.js';
import { isPassed, pointsPerAnswer } from '../../domain/rules.js';
import { award } from '../leagues/economy.js';
import * as repo from './repository.js';

/** Settles a finished level. Points are paid the first time a level is passed, never for replays. */
export async function settleLevel(
  tx: Tx, config: GameConfig, now: Date,
  attempt: { userId: string; sessionId: string; courseCode: string; level: number; correct: number; total: number },
): Promise<SessionResult> {
  const { userId, courseCode, level, correct, total } = attempt;
  const [user] = await tx.select({ epoch: users.progressEpoch }).from(users).where(eq(users.id, userId));
  const highest = await repo.highestLevel(tx, userId, courseCode);
  if (level > highest + 1) fail('LEVEL_LOCKED');

  const passed = isPassed(config, correct, total);
  await repo.addCourseStats(tx, userId, courseCode, total, correct);
  let pointsAwarded = 0;
  if (passed && level > highest) {
    await repo.saveLevel(tx, userId, courseCode, level, now);
    const amount = correct * pointsPerAnswer(config, level);
    const paid = await award(tx, config, now, {
      userId, kind: 'points', amount, reason: 'level_passed', reference: attempt.sessionId,
      key: `level:${userId}:${user!.epoch}:${courseCode}:${level}`,
    });
    if (paid) pointsAwarded = amount;
  }
  await tx.insert(events).values({
    id: uuidv7(), userId, type: 'quiz_completed', data: { courseCode, level, passed }, createdAt: now,
  });
  return { correct, total, passed, pointsAwarded, starsAwarded: 0 };
}
