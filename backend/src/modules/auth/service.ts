import { eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { Ctx } from '../../core/context.js';
import { randomToken, sha256 } from '../../core/crypto.js';
import { fail } from '../../core/errors.js';
import { consume } from '../../core/rate-limit.js';
import { DAY_MS } from '../../core/time.js';
import type { Executor } from '../../db/client.js';
import { authIdentities, emailTokens, refreshTokens, userTotals, users } from '../../db/schema.js';
import type { Language } from './mailer.js';
import * as repo from './repository.js';
import { ACCESS_TTL_SEC, signAccessToken } from './tokens.js';

const REFRESH_TTL_MS = 60 * DAY_MS;
export const EMAIL_TOKEN_TTL_MS = 15 * 60 * 1000;

type User = typeof users.$inferSelect;

async function createUser(db: Executor, email: string, language: Language, now: Date): Promise<User> {
  const [user] = await db.insert(users)
    .values({ id: uuidv7(), email, language, createdAt: now, lastActiveAt: now })
    .returning();
  await db.insert(userTotals).values({ userId: user!.id, starsReachedAt: now });
  return user!;
}

async function issueSession(
  ctx: Ctx, db: Executor, user: { id: string; status: User['status'] }, familyId: string, deviceName: string | null,
) {
  const refreshToken = randomToken();
  const now = ctx.now();
  await db.insert(refreshTokens).values({
    id: uuidv7(), userId: user.id, familyId, deviceName, tokenHash: sha256(refreshToken),
    expiresAt: new Date(now.getTime() + REFRESH_TTL_MS), createdAt: now,
  });
  return {
    accessToken: await signAccessToken(ctx, user.id, familyId),
    refreshToken,
    expiresIn: ACCESS_TTL_SEC,
    userId: user.id,
    onboarded: user.status === 'active',
  };
}

function assertCanSignIn(user: User): void {
  if (user.status === 'disabled' || user.status === 'deleted' || user.isBot) fail('FORBIDDEN');
}

export async function signInWithGoogle(ctx: Ctx, input: { idToken: string; language: Language; deviceName?: string }) {
  const identity = await ctx.google(input.idToken);
  return ctx.db.transaction(async (tx) => {
    let user = await repo.findUserByGoogleSubject(tx, identity.subject);
    if (!user) {
      // Google has verified the address, so it may link to an account created by email link.
      user = await repo.findUserByEmail(tx, identity.email)
        ?? await createUser(tx, identity.email.toLowerCase(), input.language, ctx.now());
      await tx.insert(authIdentities).values({ provider: 'google', subject: identity.subject, userId: user.id });
    }
    assertCanSignIn(user);
    return issueSession(ctx, tx, user, uuidv7(), input.deviceName ?? null);
  });
}

export async function createEmailToken(
  ctx: Ctx, input: { email: string; language: Language; purpose: 'sign_in' | 'change_email'; userId?: string },
) {
  const token = randomToken();
  const now = ctx.now();
  await ctx.db.insert(emailTokens).values({
    tokenHash: sha256(token), email: input.email, language: input.language, purpose: input.purpose,
    userId: input.userId, expiresAt: new Date(now.getTime() + EMAIL_TOKEN_TTL_MS), createdAt: now,
  });
  const link = new URL(ctx.env.APP_LINK_URL);
  link.searchParams.set('token', token);
  link.searchParams.set('purpose', input.purpose);
  await ctx.mailer(input.email, input.language, { kind: input.purpose, link: link.toString() });
}

/** Behaves the same whether or not an account exists. */
export async function requestEmailLink(ctx: Ctx, input: { email: string; language: Language }) {
  await consume(ctx.db, `email-link:${sha256(input.email)}`, 5, 3600, ctx.now());
  await createEmailToken(ctx, { ...input, purpose: 'sign_in' });
  return { accepted: true as const };
}

export async function verifyEmailLink(ctx: Ctx, input: { token: string; deviceName?: string }) {
  return ctx.db.transaction(async (tx) => {
    const token = await repo.takeEmailToken(tx, sha256(input.token), 'sign_in', ctx.now());
    if (!token) fail('TOKEN_INVALID');
    const user = await repo.findUserByEmail(tx, token.email)
      ?? await createUser(tx, token.email, token.language, ctx.now());
    assertCanSignIn(user);
    return issueSession(ctx, tx, user, uuidv7(), input.deviceName ?? null);
  });
}

export async function refresh(ctx: Ctx, refreshToken: string) {
  const now = ctx.now();
  const outcome = await ctx.db.transaction(async (tx) => {
    const [token] = await tx.select().from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, sha256(refreshToken))).for('update');
    if (!token || token.revokedAt || token.expiresAt <= now) return null;
    if (token.rotatedAt) {
      // A rotated token came back: someone else holds a copy, so the whole session ends.
      await repo.revokeFamily(tx, token.familyId, now);
      return null;
    }
    const [user] = await tx.select().from(users).where(eq(users.id, token.userId));
    if (!user || user.status === 'disabled' || user.status === 'deleted') return null;
    await tx.update(refreshTokens).set({ rotatedAt: now }).where(eq(refreshTokens.id, token.id));
    return issueSession(ctx, tx, user, token.familyId, token.deviceName);
  });
  // Thrown outside the transaction so that a family revocation is committed.
  return outcome ?? fail('TOKEN_INVALID');
}

export async function logout(ctx: Ctx, refreshToken: string): Promise<void> {
  const [token] = await ctx.db.select({ familyId: refreshTokens.familyId }).from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, sha256(refreshToken)));
  if (token) await repo.revokeFamily(ctx.db, token.familyId, ctx.now());
}
