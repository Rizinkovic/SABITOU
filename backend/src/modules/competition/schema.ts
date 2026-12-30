import { z } from 'zod';
import { dateOnly, isoTime, language, uuid } from '../../core/schemas.js';

const int = z.number().int();

export const week = z.strictObject({
  weekStart: dateOnly,
  closesAt: isoTime,
  serverNow: isoTime,
  rounds: z.array(z.strictObject({
    id: uuid,
    number: int,
    opensAt: isoTime,
    state: z.enum(['locked', 'open', 'started', 'completed', 'forfeited']),
    correct: int.nullable(),
    stars: int.nullable(),
  })),
  stars: int,
  topPercent: int.nullable(),
  previousWeek: z.strictObject({ stars: int, topPercent: int.nullable() }).nullable(),
});

export const startBody = z.strictObject({ clientUuid: uuid, language: language.optional() });
