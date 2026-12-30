import type { GameConfig } from '../core/config.js';

/** Pure game rules. The Android app mirrors them for display only; these decide. */
export const LEAGUES = ['NOOB', 'SAVVY', 'BRONZE', 'SILVER', 'GOLD'] as const;
export type LeagueName = (typeof LEAGUES)[number];

export const SIGNS = [
  'CAPRICORN', 'AQUARIUS', 'PISCES', 'ARIES', 'TAURUS', 'GEMINI',
  'CANCER', 'LEO', 'VIRGO', 'LIBRA', 'SCORPIO', 'SAGITTARIUS',
] as const;

/** First day of the next sign, January to December. */
const SIGN_CUTOFFS = [20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22];

export function astrologicalSign(birthDate: string): (typeof SIGNS)[number] {
  const month = Number(birthDate.slice(5, 7)) - 1;
  const shift = Number(birthDate.slice(8, 10)) >= SIGN_CUTOFFS[month]! ? 1 : 0;
  return SIGNS[(month + shift) % 12]!;
}

export const pointsPerAnswer = (config: GameConfig, level: number): number =>
  config.levels.pointsTiers.reduce((points, tier) => (level >= tier.fromLevel ? tier.points : points), 0);

export const questionsPerLevel = (config: GameConfig, level: number): number =>
  level < config.levels.standardFromLevel ? config.levels.questionsEarly : config.levels.questionsStandard;

export const isPassed = (config: GameConfig, correct: number, total: number): boolean =>
  total > 0 && correct * 100 >= total * config.levels.passPercent;

export function bandOf(level: number): number {
  if (level <= 10) return 1;
  if (level <= 30) return 2;
  if (level <= 60) return 3;
  if (level <= 100) return 4;
  if (level <= 200) return 5;
  return 6;
}

export const leagueFor = (config: GameConfig, stars: number): number =>
  config.leagueThresholds.reduce((league, threshold, index) => (stars >= threshold ? index : league), 0);

export const competitionStars = (config: GameConfig, correct: number): number =>
  correct * config.competition.starsPerCorrect
  + (correct === config.competition.questions ? config.competition.perfectBonus : 0);
