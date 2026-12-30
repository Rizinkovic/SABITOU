import { z } from 'zod';
import { isoTime, language, question, uuid } from '../../core/schemas.js';

const int = z.number().int();

export const createSessionBody = z.strictObject({
  clientUuid: uuid, courseCode: z.string().max(60), level: int.min(1).max(100_000), language: language.optional(),
});

export const sessionView = z.strictObject({
  sessionId: uuid,
  mode: z.enum(['quiz', 'competition']),
  courseCode: z.string().nullable(),
  level: int.nullable(),
  total: int,
  answered: int,
  score: int,
  /** The current question and the one after it. */
  questions: z.array(question),
  serverNow: isoTime,
}).meta({ id: 'QuizSession' });

export const answerBody = z.strictObject({
  index: int.min(0),
  choiceId: z.string().max(2).nullable(),
  /** When the question appeared, in server time (correct the device clock using serverNow). */
  shownAt: isoTime,
});

export const answerResult = z.strictObject({
  index: int,
  correct: z.boolean(),
  correctOptionId: z.string(),
  explanation: z.string(),
  timedOut: z.boolean(),
  score: int,
  upcoming: question.nullable(),
  serverNow: isoTime,
});

export const sessionResult = z.strictObject({
  correct: int, total: int, passed: z.boolean(), pointsAwarded: int, starsAwarded: int,
}).meta({ id: 'SessionResult' });

export const packsQuery = z.strictObject({ courseCode: z.string().max(60), language: language.optional() });

export const pack = z.strictObject({
  courseCode: z.string(),
  level: int,
  language,
  expiresAt: isoTime,
  token: z.string(),
  questions: z.array(z.strictObject({ ...question.shape, correctOptionId: z.string(), explanation: z.string() })),
});

export const packList = z.strictObject({ packs: z.array(pack) });

export const syncBody = z.strictObject({
  attempts: z.array(z.strictObject({
    clientUuid: uuid,
    packToken: z.string().max(4000),
    completedAt: isoTime,
    answers: z.array(z.strictObject({
      questionId: uuid, choiceId: z.string().max(2).nullable(), elapsedMs: int.min(0).max(600_000),
    })).max(20),
  })).min(1).max(30),
});

export const syncResult = z.strictObject({
  results: z.array(z.strictObject({
    clientUuid: uuid,
    status: z.enum(['accepted', 'rejected']),
    code: z.string().nullable(),
    result: sessionResult.nullable(),
  })),
});
