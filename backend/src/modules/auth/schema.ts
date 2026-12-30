import { z } from 'zod';
import { language, uuid } from '../../core/schemas.js';

const email = z.email().max(254).transform((v) => v.toLowerCase());
const deviceName = z.string().max(80).optional();

export const googleBody = z.strictObject({ idToken: z.string().min(1).max(4096), language: language.default('en'), deviceName });
export const emailRequestBody = z.strictObject({ email, language: language.default('en') });
export const emailVerifyBody = z.strictObject({ token: z.string().min(20).max(100), deviceName });
export const refreshBody = z.strictObject({ refreshToken: z.string().min(20).max(100) });

export const session = z.strictObject({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int(),
  userId: uuid,
  onboarded: z.boolean(),
}).meta({ id: 'Session' });
