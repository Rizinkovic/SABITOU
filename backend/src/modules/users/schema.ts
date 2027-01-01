import { z } from 'zod';
import { LEAGUES, SIGNS } from '../../domain/rules.js';
import { dateOnly, isoTime, language, uuid } from '../../core/schemas.js';
import { AVATAR_COUNT, BIO_MAX_LENGTH, COLOR_COUNT } from './limits.js';

const int = z.number().int();
export const username = z.string().regex(/^[A-Za-z0-9_]{3,20}$/);
const notificationPrefs = z.strictObject({
  friendRequest: z.boolean().optional(),
  chatMessage: z.boolean().optional(),
  clashInvite: z.boolean().optional(),
  competitionOpen: z.boolean().optional(),
  leagueUp: z.boolean().optional(),
});

export const updateProfileBody = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  sex: z.enum(['female', 'male']).optional(),
  birthDate: dateOnly.optional(),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  bio: z.string().max(BIO_MAX_LENGTH).optional(),
  avatarId: int.min(1).max(AVATAR_COUNT).optional(),
  colorId: int.min(1).max(COLOR_COUNT).optional(),
  language: language.optional(),
  notificationPrefs: notificationPrefs.optional(),
  consents: z.strictObject({
    terms: z.literal(true).optional(), privacy: z.literal(true).optional(), parental: z.literal(true).optional(),
  }).optional(),
});

export const profile = z.strictObject({
  id: uuid,
  email: z.string(),
  onboarded: z.boolean(),
  missing: z.array(z.enum(['name', 'username', 'sex', 'birthDate', 'phone', 'country', 'domainCode', 'terms', 'privacy', 'parental'])),
  username: z.string().nullable(),
  usernameChangeAllowedAt: isoTime.nullable(),
  name: z.string().nullable(),
  sex: z.enum(['female', 'male']).nullable(),
  birthDate: dateOnly.nullable(),
  sign: z.enum(SIGNS).nullable(),
  phone: z.string().nullable(),
  country: z.string().nullable(),
  domainCode: z.string().nullable(),
  courseCodes: z.array(z.string()),
  bio: z.string(),
  avatarId: int,
  colorId: int,
  language,
  notificationPrefs,
  points: int,
  stars: int,
  league: z.enum(LEAGUES),
  highestLevel: int,
}).meta({ id: 'Profile' });

export const usernameBody = z.strictObject({ username });
export const usernameQuery = z.strictObject({ username });
export const availability = z.strictObject({ available: z.boolean() });

export const domainBody = z.strictObject({
  domainCode: z.string().max(10),
  confirm: z.literal(true).optional(),
  googleIdToken: z.string().max(4096).optional(),
  emailToken: z.string().max(100).optional(),
});

export const coursesBody = z.strictObject({ courseCodes: z.array(z.string().max(60)).max(10) });
export const emailBody = z.strictObject({ email: z.email().max(254).transform((v) => v.toLowerCase()) });
export const emailConfirmBody = z.strictObject({ token: z.string().min(20).max(100) });
export const deviceBody = z.strictObject({ fcmToken: z.string().min(10).max(512), platform: z.enum(['android', 'ios']) });

export const sessionList = z.strictObject({
  sessions: z.array(z.strictObject({ id: uuid, deviceName: z.string().nullable(), lastUsedAt: isoTime, current: z.boolean() })),
});

export const stats = z.strictObject({
  points: int,
  stars: int,
  league: z.enum(LEAGUES),
  starsToNextLeague: int.nullable(),
  duels: z.strictObject({ played: int, won: int }),
  courses: z.array(z.strictObject({ courseCode: z.string(), highestLevel: int, sessions: int, answered: int, correct: int })),
  streakDays: int,
  timeSpentSec: int,
  week: z.array(z.strictObject({ date: dateOnly, answered: int })),
});
