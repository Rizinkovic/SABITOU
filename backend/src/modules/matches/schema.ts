import { z } from 'zod';
import { isoTime, language, publicUser, question, uuid } from '../../core/schemas.js';

const int = z.number().int();

export const matchmakingBody = z.strictObject({ courseCode: z.string().max(60) });
export const matchmaking = z.strictObject({
  status: z.enum(['waiting', 'matched']), matchId: uuid.nullable(), serverNow: isoTime,
});

export const matchQuery = z.strictObject({ language: language.optional() });

export const matchState = z.strictObject({
  id: uuid,
  mode: z.enum(['duel', 'clash']),
  courseCode: z.string(),
  state: z.enum(['pending', 'active', 'finished', 'expired']),
  live: z.boolean(),
  serverNow: isoTime,
  expiresAt: isoTime,
  total: int,
  /** Null until this player has started and after the last question closes. */
  current: z.strictObject({ index: int, opensAt: isoTime, closesAt: isoTime, answered: z.boolean() }).nullable(),
  /** The current question and the one after it. */
  questions: z.array(question),
  players: z.array(z.strictObject({
    userId: publicUser.shape.id, username: z.string(), avatarId: int, colorId: int,
    isMe: z.boolean(), answered: int, score: int, forfeited: z.boolean(),
  })),
  result: z.strictObject({ winnerUserId: uuid.nullable(), starsAwarded: int, pointsAwarded: int }).nullable(),
}).meta({ id: 'Match' });

export const answerBody = z.strictObject({
  index: int.min(0), choiceId: z.string().max(2).nullable(), language: language.optional(),
});

export const answerResult = z.strictObject({
  index: int, correct: z.boolean(), correctOptionId: z.string(), explanation: z.string(), match: matchState,
});

export const clashBody = z.strictObject({ friendId: uuid, courseCode: z.string().max(60) });

export const clashList = z.strictObject({
  clashes: z.array(z.strictObject({
    matchId: uuid, courseCode: z.string(), state: z.enum(['pending', 'active']), incoming: z.boolean(),
    myTurnStarted: z.boolean(), opponent: publicUser, expiresAt: isoTime,
  })),
});
