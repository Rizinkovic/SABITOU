import { z } from 'zod';
import type { Executor } from '../db/client.js';
import { config as configTable } from '../db/schema.js';

/**
 * Game numbers from the Project Overview. A row in the `config` table with the same
 * top-level key replaces that section, so the owner can change rules without a release.
 */
const int = z.number().int();

export const configSchema = z.object({
  levels: z.object({
    pointsTiers: z.array(z.object({ fromLevel: int, points: int })).min(1),
    questionsEarly: int,
    questionsStandard: int,
    standardFromLevel: int,
    passPercent: int.min(1).max(100),
    master: int,
  }),
  leagueThresholds: z.array(int).length(5),
  timing: z.object({
    graceMs: int, minAnswerMs: int,
    /** Longest gap between the last answer and the next timer starting. */
    autoAdvanceMs: int, readingPauseMs: int,
    matchGapMs: int, matchStartDelayMs: int, disconnectMs: int,
  }),
  duel: z.object({ winStars: int, dailyStarredWins: int, dailyStarredWinsPerOpponent: int }),
  clash: z.object({ pointsPerCorrect: int, dailyPointClashesPerFriend: int, expiryHours: int }),
  matchmaking: z.object({ botAfterMinMs: int, botAfterMaxMs: int, staleMs: int }),
  matchQuestions: int,
  competition: z.object({
    roundBands: z.array(int.min(1).max(6)).min(1),
    questions: int, starsPerCorrect: int, perfectBonus: int, percentileMinActive: int,
  }),
  offline: z.object({ packLevels: int, packDays: int }),
  account: z.object({
    minAge: int, adultAge: int, maxAdditionalCourses: int,
    usernameChangeDays: int, purgeAfterDays: int, legalVersion: z.string(),
  }),
  chat: z.object({ maxLength: int, ttlHours: int }),
  notifications: z.object({ dailyCap: int, quietStartHour: int, quietEndHour: int }),
  app: z.object({ latestVersion: z.string(), minVersion: z.string(), downloadUrl: z.url().nullable() }),
  questionBank: z.object({
    stockTargets: z.array(int).length(6),
    reviewFromBand: int,
    reportQuarantine: int,
    batchSize: int.min(1).max(10),
    batchesPerRun: int,
  }),
  ai: z.object({
    generatorModel: z.string(), verifierModel: z.string(),
    requestsPerDay: int, tokensPerDay: int, urgentReservePercent: int.min(0).max(100),
  }),
});

export type GameConfig = z.infer<typeof configSchema>;

export const DEFAULT_CONFIG: GameConfig = {
  levels: {
    pointsTiers: [
      { fromLevel: 1, points: 1 }, { fromLevel: 11, points: 2 },
      { fromLevel: 101, points: 5 }, { fromLevel: 201, points: 10 },
    ],
    questionsEarly: 5, questionsStandard: 10, standardFromLevel: 10, passPercent: 80, master: 200,
  },
  leagueThresholds: [0, 2000, 5000, 8000, 10000],
  timing: {
    graceMs: 2000, minAnswerMs: 700, autoAdvanceMs: 5000, readingPauseMs: 30_000,
    matchGapMs: 2000, matchStartDelayMs: 4000, disconnectMs: 20_000,
  },
  duel: { winStars: 10, dailyStarredWins: 10, dailyStarredWinsPerOpponent: 3 },
  clash: { pointsPerCorrect: 1, dailyPointClashesPerFriend: 5, expiryHours: 24 },
  matchmaking: { botAfterMinMs: 6000, botAfterMaxMs: 10_000, staleMs: 5000 },
  matchQuestions: 10,
  competition: {
    roundBands: [1, 2, 2, 3, 3], questions: 10, starsPerCorrect: 2, perfectBonus: 10, percentileMinActive: 100,
  },
  offline: { packLevels: 3, packDays: 7 },
  account: {
    minAge: 13, adultAge: 18, maxAdditionalCourses: 3,
    usernameChangeDays: 90, purgeAfterDays: 14, legalVersion: '1.0',
  },
  chat: { maxLength: 500, ttlHours: 24 },
  notifications: { dailyCap: 6, quietStartHour: 21, quietEndHour: 7 },
  app: { latestVersion: '1.0.0', minVersion: '1.0.0', downloadUrl: null },
  questionBank: {
    stockTargets: [160, 100, 60, 40, 40, 20], reviewFromBand: 4, reportQuarantine: 3, batchSize: 5, batchesPerRun: 2,
  },
  ai: {
    generatorModel: 'openai/gpt-oss-120b', verifierModel: 'openai/gpt-oss-20b',
    requestsPerDay: 1000, tokensPerDay: 200_000, urgentReservePercent: 15,
  },
};

export async function loadConfig(db: Executor): Promise<GameConfig> {
  const rows = await db.select().from(configTable);
  const overrides = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return configSchema.parse({ ...DEFAULT_CONFIG, ...overrides });
}
