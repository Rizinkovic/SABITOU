import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';
import { authIdentities, emailTokens, refreshTokens, users } from '../../db/schema.js';

export const findUserByEmail = async (db: Executor, email: string) =>
  (await db.select().from(users).where(eq(users.email, email)))[0];

export const findUserByGoogleSubject = async (db: Executor, subject: string) =>
  (await db.select({ user: users }).from(authIdentities)
    .innerJoin(users, eq(users.id, authIdentities.userId))
    .where(and(eq(authIdentities.provider, 'google'), eq(authIdentities.subject, subject))))[0]?.user;

export const revokeFamily = (db: Executor, familyId: string, now: Date) =>
  db.update(refreshTokens).set({ revokedAt: now })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));

export const revokeAllSessions = (db: Executor, userId: string, now: Date) =>
  db.update(refreshTokens).set({ revokedAt: now })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));

/** Marks the token used and returns it, so that two requests cannot both succeed. */
export const takeEmailToken = async (db: Executor, tokenHash: string, purpose: 'sign_in' | 'change_email', now: Date) =>
  (await db.update(emailTokens).set({ usedAt: now })
    .where(and(
      eq(emailTokens.tokenHash, tokenHash), eq(emailTokens.purpose, purpose),
      isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, now),
    ))
    .returning())[0];
