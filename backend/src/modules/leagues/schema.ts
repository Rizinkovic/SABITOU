import { z } from 'zod';
import { publicUser } from '../../core/schemas.js';
import { LEAGUES } from '../../domain/rules.js';

const int = z.number().int();

export const leaderboardQuery = z.strictObject({ scope: z.enum(['weekly', 'allTime']) });

export const leaderboard = z.strictObject({
  scope: z.enum(['weekly', 'allTime']),
  league: z.enum(LEAGUES),
  domainCode: z.string(),
  entries: z.array(z.strictObject({
    rank: int, userId: publicUser.shape.id, username: z.string(), avatarId: int, colorId: int, stars: int,
  })),
  me: z.strictObject({ rank: int, stars: int }).nullable(),
  topPercent: int.nullable(),
});
