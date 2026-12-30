import { and, eq, gte, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { type GameConfig, loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { addDays, doualaDate, doualaHour, startOfDoualaDay } from '../../core/time.js';
import { devices, notifications, users } from '../../db/schema.js';

type Notification = typeof notifications.$inferSelect;

const PREFERENCE = {
  friend_request: 'friendRequest',
  chat_message: 'chatMessage',
  clash_invite: 'clashInvite',
  competition_open: 'competitionOpen',
  league_up: 'leagueUp',
} as const;

/** The end of the current quiet period, or undefined outside quiet hours. */
export function quietUntil(config: GameConfig, now: Date): Date | undefined {
  const { quietStartHour: start, quietEndHour: end } = config.notifications;
  const hour = doualaHour(now);
  const quiet = start > end ? hour >= start || hour < end : hour >= start && hour < end;
  if (!quiet) return undefined;
  const day = hour >= end ? addDays(doualaDate(now), 1) : doualaDate(now);
  return new Date(startOfDoualaDay(day).getTime() + end * 60 * 60 * 1000);
}

async function claim(ctx: Ctx, userId: string | undefined, max: number): Promise<Notification[]> {
  const now = ctx.now();
  return ctx.db.transaction(async (tx) => {
    const due = await tx.select({ id: notifications.id }).from(notifications)
      .where(and(
        isNull(notifications.sentAt), lte(notifications.dueAt, now),
        userId ? eq(notifications.userId, userId) : undefined,
      ))
      .limit(max).for('update', { skipLocked: true });
    if (due.length === 0) return [];
    return tx.update(notifications).set({ sentAt: now })
      .where(inArray(notifications.id, due.map((d) => d.id))).returning();
  });
}

async function send(ctx: Ctx, config: GameConfig, notice: Notification): Promise<void> {
  const [user] = await ctx.db.select().from(users).where(eq(users.id, notice.userId));
  if (!user || user.isBot || user.status !== 'active') return;
  if (user.notificationPrefs[PREFERENCE[notice.type]] === false) return;

  const later = quietUntil(config, ctx.now());
  if (later) {
    await ctx.db.update(notifications).set({ sentAt: null, dueAt: later }).where(eq(notifications.id, notice.id));
    return;
  }
  const [{ today }] = await ctx.db.select({ today: sql<number>`count(*)::int` }).from(notifications)
    .where(and(
      eq(notifications.userId, user.id), isNotNull(notifications.sentAt),
      gte(notifications.sentAt, startOfDoualaDay(doualaDate(ctx.now()))),
    )) as [{ today: number }];
  if (today > config.notifications.dailyCap) return;

  for (const device of await ctx.db.select().from(devices).where(eq(devices.userId, user.id))) {
    const outcome = await ctx.push(device.fcmToken, { type: notice.type, ...notice.data });
    if (outcome === 'invalid_token') await ctx.db.delete(devices).where(eq(devices.fcmToken, device.fcmToken));
  }
}

/** Sends what is due. Failures are logged and never fail the request that triggered them. */
export async function deliverDue(ctx: Ctx, userId?: string, max = 200): Promise<number> {
  const config = await loadConfig(ctx.db);
  const claimed = await claim(ctx, userId, max);
  for (const notice of claimed) {
    await send(ctx, config, notice).catch((error: unknown) =>
      ctx.log.warn({ type: notice.type, error: (error as Error).message }, 'push failed'));
  }
  return claimed.length;
}
