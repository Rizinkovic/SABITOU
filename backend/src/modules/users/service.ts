import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { uuidv7 } from 'uuidv7';
import { type GameConfig, loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { decrypt, encrypt, sha256 } from '../../core/crypto.js';
import { fail } from '../../core/errors.js';
import { ageOn, DAY_MS, weekStartOf } from '../../core/time.js';
import type { Executor, Tx } from '../../db/client.js';
import {
  auditLog, consents, courses, courseStats, devices, domains, levelProgress, matchmakingQueue, userCourses,
  users, userTotals, weeklyScores,
} from '../../db/schema.js';
import { astrologicalSign, LEAGUES } from '../../domain/rules.js';
import * as authRepo from '../auth/repository.js';
import { createEmailToken } from '../auth/service.js';
import { award } from '../leagues/economy.js';
import { totalsOf } from '../leagues/visibility.js';
import * as repo from './repository.js';
import type { domainBody, updateProfileBody } from './schema.js';

type User = typeof users.$inferSelect;
type Missing = 'name' | 'username' | 'sex' | 'birthDate' | 'phone' | 'country' | 'domainCode' | 'terms' | 'privacy' | 'parental';

async function missingFields(db: Executor, config: GameConfig, user: User, now: Date): Promise<Missing[]> {
  const accepted = await repo.consentKindsOf(db, user.id, config.account.legalVersion);
  const missing: Missing[] = [];
  const fields = [
    ['name', user.name], ['username', user.username], ['sex', user.sex], ['birthDate', user.birthDate],
    ['phone', user.phoneEncrypted], ['country', user.country], ['domainCode', user.domainCode],
  ] as const;
  for (const [field, value] of fields) if (!value) missing.push(field);
  if (!accepted.includes('terms')) missing.push('terms');
  if (!accepted.includes('privacy')) missing.push('privacy');
  if (user.birthDate && ageOn(user.birthDate, now) < config.account.adultAge && !accepted.includes('parental')) {
    missing.push('parental');
  }
  return missing;
}

/** Sign-up is saved field by field; the account becomes playable once nothing is missing. */
async function activateIfComplete(tx: Tx, config: GameConfig, userId: string, now: Date): Promise<void> {
  const user = await repo.findById(tx, userId);
  if (user!.status !== 'onboarding') return;
  if ((await missingFields(tx, config, user!, now)).length === 0) {
    await tx.update(users).set({ status: 'active' }).where(eq(users.id, userId));
  }
}

export async function getProfile(ctx: Ctx, userId: string) {
  const config = await loadConfig(ctx.db);
  const user = (await repo.findById(ctx.db, userId))!;
  const [totals, courseCodes, highestLevel, missing] = await Promise.all([
    totalsOf(ctx.db, userId),
    repo.courseCodesOf(ctx.db, userId),
    repo.highestLevelOf(ctx.db, userId),
    missingFields(ctx.db, config, user, ctx.now()),
  ]);
  const changeAllowedAt = user.usernameChangedAt
    ? new Date(user.usernameChangedAt.getTime() + config.account.usernameChangeDays * DAY_MS)
    : null;
  return {
    id: user.id,
    email: user.email,
    onboarded: user.status === 'active',
    missing,
    username: user.username,
    usernameChangeAllowedAt: changeAllowedAt && changeAllowedAt > ctx.now() ? changeAllowedAt.toISOString() : null,
    name: user.name,
    sex: user.sex,
    birthDate: user.birthDate,
    sign: user.birthDate ? astrologicalSign(user.birthDate) : null,
    phone: user.phoneEncrypted ? decrypt(user.phoneEncrypted, ctx.env.FIELD_ENCRYPTION_KEY, `phone:${user.id}`) : null,
    country: user.country,
    domainCode: user.domainCode,
    courseCodes,
    bio: user.bio,
    avatarId: user.avatarId,
    colorId: user.colorId,
    language: user.language,
    notificationPrefs: user.notificationPrefs,
    points: totals.points,
    stars: totals.stars,
    league: LEAGUES[totals.league]!,
    highestLevel,
  };
}

export async function updateProfile(ctx: Ctx, userId: string, input: z.output<typeof updateProfileBody>) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  await ctx.db.transaction(async (tx) => {
    const user = (await repo.lockById(tx, userId))!;
    const { phone, consents: accepted, notificationPrefs, birthDate, ...plain } = input;
    if (birthDate && birthDate !== user.birthDate) {
      // Fixed once given, otherwise the age and consent rules could be edited around.
      if (user.birthDate) fail('BIRTH_DATE_LOCKED');
      const age = ageOn(birthDate, now);
      if (age < config.account.minAge) fail('AGE_RESTRICTED');
      if (age > 120) fail('VALIDATION_FAILED');
    }
    const changes = {
      ...plain,
      ...(birthDate && { birthDate }),
      ...(phone && { phoneEncrypted: encrypt(phone, ctx.env.FIELD_ENCRYPTION_KEY, `phone:${userId}`) }),
      ...(notificationPrefs && { notificationPrefs: { ...user.notificationPrefs, ...notificationPrefs } as Record<string, boolean> }),
    };
    if (Object.keys(changes).length > 0) await tx.update(users).set(changes).where(eq(users.id, userId));
    const kinds = (['terms', 'privacy', 'parental'] as const).filter((kind) => accepted?.[kind]);
    if (kinds.length > 0) {
      await tx.insert(consents)
        .values(kinds.map((kind) => ({ userId, kind, version: config.account.legalVersion, acceptedAt: now })))
        .onConflictDoNothing();
    }
    await activateIfComplete(tx, config, userId, now);
  });
  return getProfile(ctx, userId);
}

export async function isUsernameAvailable(ctx: Ctx, userId: string, username: string) {
  const user = (await repo.findById(ctx.db, userId))!;
  const own = user.username?.toLowerCase() === username.toLowerCase();
  return { available: own || !(await repo.usernameExists(ctx.db, username)) };
}

export async function changeUsername(ctx: Ctx, userId: string, username: string) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  await ctx.db.transaction(async (tx) => {
    const user = (await repo.lockById(tx, userId))!;
    if (user.username === username) return;
    // Choosing the first username, or fixing its capitals, does not start the waiting period.
    const isChange = user.username !== null && user.username.toLowerCase() !== username.toLowerCase();
    if (isChange && user.usernameChangedAt
      && now.getTime() - user.usernameChangedAt.getTime() < config.account.usernameChangeDays * DAY_MS) {
      fail('USERNAME_CHANGE_TOO_SOON');
    }
    if (user.username?.toLowerCase() !== username.toLowerCase() && await repo.usernameExists(tx, username)) {
      fail('USERNAME_TAKEN');
    }
    await tx.update(users).set({ username, ...(isChange && { usernameChangedAt: now }) }).where(eq(users.id, userId));
    await activateIfComplete(tx, config, userId, now);
  });
  return getProfile(ctx, userId);
}

async function assertReauthenticated(ctx: Ctx, tx: Tx, user: User, input: { googleIdToken?: string; emailToken?: string }) {
  if (input.googleIdToken) {
    const identity = await ctx.google(input.googleIdToken);
    const owner = await authRepo.findUserByGoogleSubject(tx, identity.subject);
    if (owner?.id === user.id) return;
  } else if (input.emailToken) {
    const token = await authRepo.takeEmailToken(tx, sha256(input.emailToken), 'sign_in', ctx.now());
    if (token && token.email.toLowerCase() === user.email.toLowerCase()) return;
  }
  fail('REAUTH_REQUIRED');
}

/** Zeroes points, stars, league and level progress, leaving ledger entries that explain why. */
async function resetProgress(tx: Tx, config: GameConfig, user: User, newDomain: string, now: Date): Promise<void> {
  const totals = await totalsOf(tx, user.id);
  const epoch = user.progressEpoch + 1;
  for (const kind of ['points', 'stars'] as const) {
    await award(tx, config, now, {
      userId: user.id, kind, amount: -totals[kind], reason: 'domain_reset', key: `reset:${user.id}:${epoch}:${kind}`,
    });
  }
  await tx.delete(levelProgress).where(eq(levelProgress.userId, user.id));
  await tx.delete(courseStats).where(eq(courseStats.userId, user.id));
  await tx.delete(weeklyScores).where(and(eq(weeklyScores.userId, user.id), eq(weeklyScores.weekStart, weekStartOf(now))));
  await tx.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, user.id));
  await tx.update(users).set({ progressEpoch: epoch }).where(eq(users.id, user.id));
  await tx.insert(auditLog).values({
    id: uuidv7(), actorId: user.id, action: 'domain_changed', target: user.id, createdAt: now,
    details: { from: user.domainCode, to: newDomain, points: totals.points, stars: totals.stars },
  });
}

export async function changeDomain(ctx: Ctx, userId: string, input: z.output<typeof domainBody>) {
  const config = await loadConfig(ctx.db);
  const now = ctx.now();
  await ctx.db.transaction(async (tx) => {
    const user = (await repo.lockById(tx, userId))!;
    if (user.domainCode === input.domainCode) return;
    const [domain] = await tx.select().from(domains).where(eq(domains.code, input.domainCode));
    if (!domain) fail('VALIDATION_FAILED');
    if (user.domainCode) {
      if (!input.confirm) fail('REAUTH_REQUIRED');
      await assertReauthenticated(ctx, tx, user, input);
      await resetProgress(tx, config, user, input.domainCode, now);
    }
    await tx.update(users).set({ domainCode: input.domainCode }).where(eq(users.id, userId));
    await tx.update(userTotals).set({ domainCode: input.domainCode }).where(eq(userTotals.userId, userId));
    await activateIfComplete(tx, config, userId, now);
  });
  return getProfile(ctx, userId);
}

export async function changeCourses(ctx: Ctx, userId: string, courseCodes: string[]) {
  const config = await loadConfig(ctx.db);
  const wanted = [...new Set(courseCodes)];
  if (wanted.length > config.account.maxAdditionalCourses) fail('VALIDATION_FAILED');
  await ctx.db.transaction(async (tx) => {
    await repo.lockById(tx, userId);
    if (wanted.length > 0) {
      const found = await tx.select({ code: courses.code }).from(courses)
        .where(and(inArray(courses.code, wanted), eq(courses.isAdditional, true), eq(courses.status, 'active')));
      if (found.length !== wanted.length) fail('COURSE_NOT_AVAILABLE');
    }
    await tx.delete(userCourses).where(eq(userCourses.userId, userId));
    if (wanted.length > 0) await tx.insert(userCourses).values(wanted.map((courseCode) => ({ userId, courseCode })));
  });
  return getProfile(ctx, userId);
}

export async function requestEmailChange(ctx: Ctx, userId: string, email: string) {
  const user = (await repo.findById(ctx.db, userId))!;
  if (await authRepo.findUserByEmail(ctx.db, email)) fail('EMAIL_TAKEN');
  await createEmailToken(ctx, { email, language: user.language, purpose: 'change_email', userId });
  return { accepted: true as const };
}

export async function confirmEmailChange(ctx: Ctx, userId: string, token: string) {
  const change = await ctx.db.transaction(async (tx) => {
    const found = await authRepo.takeEmailToken(tx, sha256(token), 'change_email', ctx.now());
    if (!found || found.userId !== userId) fail('TOKEN_INVALID');
    const user = (await repo.lockById(tx, userId))!;
    if (await authRepo.findUserByEmail(tx, found.email)) fail('EMAIL_TAKEN');
    await tx.update(users).set({ email: found.email }).where(eq(users.id, userId));
    return { previous: user.email, next: found.email, language: user.language };
  });
  // The change is already saved; a failed notice must not report it as failed.
  await ctx.mailer(change.previous, change.language, { kind: 'email_changed', newEmail: change.next })
    .catch((error: unknown) => ctx.log.warn({ error: (error as Error).message }, 'email change notice not sent'));
  return getProfile(ctx, userId);
}

export async function registerDevice(ctx: Ctx, userId: string, input: { fcmToken: string; platform: 'android' | 'ios' }) {
  const values = { userId, platform: input.platform, updatedAt: ctx.now() };
  await ctx.db.insert(devices).values({ fcmToken: input.fcmToken, ...values })
    .onConflictDoUpdate({ target: devices.fcmToken, set: values });
}

export async function listSessions(ctx: Ctx, userId: string, currentSession: string) {
  const sessions = await repo.activeSessions(ctx.db, userId, ctx.now());
  return {
    sessions: sessions.map((s) => ({ ...s, lastUsedAt: s.lastUsedAt.toISOString(), current: s.id === currentSession })),
  };
}

export async function revokeSession(ctx: Ctx, userId: string, sessionId: string): Promise<void> {
  const sessions = await repo.activeSessions(ctx.db, userId, ctx.now());
  if (!sessions.some((s) => s.id === sessionId)) fail('NOT_FOUND');
  await authRepo.revokeFamily(ctx.db, sessionId, ctx.now());
}

/** Disables the account at once; the cleanup job removes the data within the purge period. */
export async function deleteAccount(ctx: Ctx, userId: string): Promise<void> {
  const now = ctx.now();
  await ctx.db.transaction(async (tx) => {
    await tx.update(users).set({ status: 'deleted', deletedAt: now }).where(eq(users.id, userId));
    await authRepo.revokeAllSessions(tx, userId, now);
    await repo.removeSocialData(tx, userId);
  });
}

export async function getStats(ctx: Ctx, userId: string) {
  const config = await loadConfig(ctx.db);
  const [totals, byCourse, duels, days] = await Promise.all([
    totalsOf(ctx.db, userId), repo.statsByCourse(ctx.db, userId), repo.duelRecord(ctx.db, userId), repo.dailyActivity(ctx.db, userId),
  ]);
  // Cameroon is UTC+1 all year, so shifting the clock gives the local date.
  const localDay = (back: number) => new Date(ctx.now().getTime() + 3_600_000 - back * DAY_MS).toISOString().slice(0, 10);
  const byDay = new Map(days.map((d) => [d.day, d]));
  // A streak stays alive until a whole day passes without an answer.
  let streakDays = 0;
  for (let back = byDay.has(localDay(0)) ? 0 : 1; byDay.has(localDay(back)); back += 1) streakDays += 1;
  const next = config.leagueThresholds[totals.league + 1];
  return {
    points: totals.points,
    stars: totals.stars,
    league: LEAGUES[totals.league]!,
    starsToNextLeague: next === undefined ? null : next - totals.stars,
    duels,
    courses: byCourse,
    streakDays,
    timeSpentSec: Math.round(days.reduce((sum, d) => sum + d.ms, 0) / 1000),
    week: [6, 5, 4, 3, 2, 1, 0].map((back) => ({ date: localDay(back), answered: byDay.get(localDay(back))?.answered ?? 0 })),
  };
}
