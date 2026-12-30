import { z } from 'zod';
import { isoTime } from '../../core/schemas.js';

const int = z.number().int();
const names = z.strictObject({ en: z.string(), fr: z.string() });

export const progress = z.strictObject({ courseCode: z.string(), highestLevel: int });

export const bootstrap = z.strictObject({
  serverNow: isoTime,
  app: z.strictObject({ latestVersion: z.string(), minVersion: z.string(), downloadUrl: z.string().nullable() }),
  rules: z.strictObject({
    pointsTiers: z.array(z.strictObject({ fromLevel: int, points: int })),
    questionsEarly: int, questionsStandard: int, standardFromLevel: int, passPercent: int, masterLevel: int,
    leagueThresholds: z.array(int), maxAdditionalCourses: int, minAge: int, adultAge: int,
    usernameChangeDays: int, chatMaxLength: int, bioMaxLength: int, avatarCount: int, colorCount: int,
    legalVersion: z.string(),
  }),
  domains: z.array(z.strictObject({ code: z.string(), name: names })),
  courses: z.array(z.strictObject({ code: z.string(), domainCode: z.string().nullable(), isAdditional: z.boolean(), name: names })),
  facts: z.array(names),
  progress: z.array(progress),
});
