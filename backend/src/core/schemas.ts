import { z } from 'zod';

export const uuid = z.uuid();
export const idParams = z.strictObject({ id: uuid });
export const language = z.enum(['en', 'fr']);
export const isoTime = z.iso.datetime();
export const dateOnly = z.iso.date();

export const question = z.strictObject({
  id: uuid,
  type: z.literal('MCQ'),
  text: z.string(),
  options: z.array(z.strictObject({ id: z.string(), text: z.string() })).length(4),
  timeLimitSec: z.number().int(),
  level: z.number().int().nullable(),
}).meta({ id: 'Question' });

export const publicUser = z.strictObject({
  id: uuid,
  username: z.string(),
  avatarId: z.number().int(),
  colorId: z.number().int(),
}).meta({ id: 'PublicUser' });
