import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { addDays, DAY_MS, HOUR_MS, weekStartOf } from '../../core/time.js';
import { jobLocks, jobRuns } from '../../db/schema.js';
import { rollup } from '../analytics/service.js';
import { closeEndedWeeks, ensureWeek } from '../competition/week.js';
import { deliverDue } from '../notifications/service.js';
import { refillStock } from '../questions/stock.js';
import { botActivity } from './bots.js';
import { cleanup } from './cleanup.js';

async function ensureWeeks(ctx: Ctx): Promise<void> {
  const config = await loadConfig(ctx.db);
  const current = weekStartOf(ctx.now());
  await ensureWeek(ctx, config, current);
  await ensureWeek(ctx, config, addDays(current, 7));
}

async function weekClose(ctx: Ctx) {
  const closed = await closeEndedWeeks(ctx);
  await ensureWeeks(ctx);
  const week = weekStartOf(ctx.now());
  await ctx.db.execute(sql`
    insert into notifications (id, user_id, type, data, dedupe_key, due_at, created_at)
    select gen_random_uuid(), id, 'competition_open', jsonb_build_object('weekStart', ${week}::text),
      'competition:' || ${week}::text || ':' || id, ${ctx.now().toISOString()}, ${ctx.now().toISOString()}
    from users where status = 'active' and not is_bot
    on conflict (dedupe_key) do nothing`);
  return { closed };
}

async function stockQuestions(ctx: Ctx) {
  const report = await refillStock(ctx, await loadConfig(ctx.db));
  // Fills any competition round still waiting for questions.
  await ensureWeeks(ctx);
  return report;
}

/** Each job can be run again at any time and catches up on whatever was missed. */
export const JOBS = {
  'stock-questions': { run: stockQuestions, staleAfterMs: HOUR_MS },
  cleanup: { run: cleanup, staleAfterMs: HOUR_MS },
  bots: { run: botActivity, staleAfterMs: 3 * HOUR_MS },
  notify: { run: async (ctx: Ctx) => ({ processed: await deliverDue(ctx) }), staleAfterMs: 3 * HOUR_MS },
  'week-close': { run: weekClose, staleAfterMs: 8 * DAY_MS },
  rollup: { run: async (ctx: Ctx) => { await ensureWeeks(ctx); return rollup(ctx); }, staleAfterMs: 2 * DAY_MS },
} as const;

export type JobName = keyof typeof JOBS;

const LEASE_MS = 5 * 60_000;

/** A lease in a table, because session-level advisory locks do not survive a pooled connection. */
async function acquire(ctx: Ctx, name: string): Promise<boolean> {
  const now = ctx.now();
  const taken = await ctx.db.insert(jobLocks).values({ name, lockedUntil: new Date(now.getTime() + LEASE_MS) })
    .onConflictDoUpdate({
      target: jobLocks.name,
      set: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
      setWhere: lte(jobLocks.lockedUntil, now),
    })
    .returning();
  return taken.length > 0;
}

export async function runJob(ctx: Ctx, name: JobName) {
  if (!(await acquire(ctx, name))) return { job: name, skipped: true, details: null };
  const id = uuidv7();
  await ctx.db.insert(jobRuns).values({ id, name, startedAt: ctx.now() });
  try {
    const details: Record<string, unknown> = await JOBS[name].run(ctx);
    await ctx.db.update(jobRuns).set({ finishedAt: ctx.now(), ok: true, details }).where(eq(jobRuns.id, id));
    return { job: name, skipped: false, details };
  } catch (error) {
    await ctx.db.update(jobRuns).set({ finishedAt: ctx.now(), ok: false }).where(eq(jobRuns.id, id));
    throw error;
  } finally {
    await ctx.db.update(jobLocks).set({ lockedUntil: ctx.now() }).where(eq(jobLocks.name, name));
  }
}

/** Fails when any job has not succeeded recently, for an outside uptime monitor to notice. */
export async function heartbeat(ctx: Ctx) {
  const stale: string[] = [];
  for (const [name, job] of Object.entries(JOBS)) {
    const [last] = await ctx.db.select({ finishedAt: jobRuns.finishedAt }).from(jobRuns)
      .where(and(eq(jobRuns.name, name), eq(jobRuns.ok, true))).orderBy(desc(jobRuns.startedAt)).limit(1);
    if (!last?.finishedAt || ctx.now().getTime() - last.finishedAt.getTime() > job.staleAfterMs) stale.push(name);
  }
  if (stale.length > 0) {
    ctx.log.error({ stale }, 'jobs have missed their heartbeat');
    fail('SERVICE_UNAVAILABLE');
  }
  return { ok: true as const };
}
