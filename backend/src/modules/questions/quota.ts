import { and, eq, sql } from 'drizzle-orm';
import type { GameConfig } from '../../core/config.js';
import type { Executor } from '../../db/client.js';
import { aiUsage } from '../../db/schema.js';

/** Providers count days in UTC. */
const usageDay = (now: Date) => now.toISOString().slice(0, 10);

/** Non-urgent work leaves a reserve so that an empty slot can still be filled late in the day. */
export async function hasQuota(db: Executor, config: GameConfig, model: string, urgent: boolean, now: Date): Promise<boolean> {
  const [usage] = await db.select().from(aiUsage).where(and(eq(aiUsage.day, usageDay(now)), eq(aiUsage.model, model)));
  if (!usage) return true;
  if (usage.blockedUntil && usage.blockedUntil > now) return false;
  const share = urgent ? 1 : (100 - config.ai.urgentReservePercent) / 100;
  return usage.requests < config.ai.requestsPerDay * share && usage.tokens < config.ai.tokensPerDay * share;
}

export async function recordUsage(db: Executor, model: string, tokens: number, now: Date): Promise<void> {
  await db.insert(aiUsage).values({ day: usageDay(now), model, requests: 1, tokens })
    .onConflictDoUpdate({
      target: [aiUsage.day, aiUsage.model],
      set: { requests: sql`${aiUsage.requests} + 1`, tokens: sql`${aiUsage.tokens} + ${tokens}` },
    });
}

export async function blockModel(db: Executor, model: string, retryAfterSec: number, now: Date): Promise<void> {
  const blockedUntil = new Date(now.getTime() + retryAfterSec * 1000);
  await db.insert(aiUsage).values({ day: usageDay(now), model, blockedUntil })
    .onConflictDoUpdate({ target: [aiUsage.day, aiUsage.model], set: { blockedUntil } });
}
