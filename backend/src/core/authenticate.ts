import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import type { Request } from 'express';
import { refreshTokens, users } from '../db/schema.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import type { Ctx } from './context.js';
import { fail } from './errors.js';
import type { Auth } from './http.js';
import { safeEqual } from './crypto.js';

export interface Principal {
  userId: string;
  sessionId: string;
}

const ACTIVITY_PRECISION_MS = 5 * 60 * 1000;

export async function authenticate(ctx: Ctx, request: Request, auth: Auth): Promise<Principal | undefined> {
  if (auth === 'none') return undefined;
  if (auth === 'job') {
    if (!safeEqual(request.get('x-job-secret') ?? '', ctx.env.JOB_SECRET)) fail('UNAUTHENTICATED');
    return undefined;
  }
  const header = request.get('authorization');
  if (!header && auth === 'optional') return undefined;
  if (!header?.startsWith('Bearer ')) fail('UNAUTHENTICATED');
  const claims = await verifyAccessToken(ctx, header.slice('Bearer '.length));

  // A logout, revoked session or deletion takes effect at once, not when the token expires.
  const now = ctx.now();
  const [user] = await ctx.db
    .select({ status: users.status, lastActiveAt: users.lastActiveAt })
    .from(users)
    .innerJoin(refreshTokens, and(
      eq(refreshTokens.userId, users.id),
      eq(refreshTokens.familyId, claims.sessionId),
      isNull(refreshTokens.revokedAt),
      isNull(refreshTokens.rotatedAt),
      gt(refreshTokens.expiresAt, now),
    ))
    .where(eq(users.id, claims.userId));
  if (!user || user.status === 'deleted' || user.status === 'disabled') fail('UNAUTHENTICATED');
  if (auth === 'player' && user.status !== 'active') fail('ONBOARDING_REQUIRED');

  if (now.getTime() - user.lastActiveAt.getTime() > ACTIVITY_PRECISION_MS) {
    await ctx.db.update(users).set({ lastActiveAt: now })
      .where(and(eq(users.id, claims.userId), lt(users.lastActiveAt, now)));
  }
  return claims;
}
