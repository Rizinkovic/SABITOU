import { sql } from 'drizzle-orm';
import type { Ctx } from '../../core/context.js';
import { addDays, DAY_MS, doualaDate, startOfDoualaDay } from '../../core/time.js';

const RETENTION = { events: 30, answers: 90, jobRuns: 30, aiUsage: 90 };
/** A question answered this often with an implausible success rate is probably wrong. */
const ABNORMAL = { minServed: 50, lowPercent: 10, highPercent: 98 };
const JUMP = { minAnswers: 30, nowPercent: 95, beforePercent: 60 };

/** Aggregates yesterday for real players. Re-running replaces the same rows. */
async function aggregate(ctx: Ctx, day: string): Promise<void> {
  const from = startOfDoualaDay(day).toISOString();
  const to = startOfDoualaDay(addDays(day, 1)).toISOString();
  await ctx.db.execute(sql`
    insert into daily_stats (day, metric, value)
    select ${day}::date, metric, value from (
      select 'signups' as metric, count(*) as value from users
        where not is_bot and created_at >= ${from} and created_at < ${to}
      union all select 'active_users', count(distinct q.user_id) from quiz_sessions q join users u on u.id = q.user_id
        where not u.is_bot and q.created_at >= ${from} and q.created_at < ${to}
      union all select 'sessions_completed', count(*) from quiz_sessions
        where state = 'completed' and created_at >= ${from} and created_at < ${to}
      union all select 'matches_finished', count(*) from matches
        where state = 'finished' and finished_at >= ${from} and finished_at < ${to}
      union all select 'questions_added', count(*) from questions
        where created_at >= ${from} and created_at < ${to}
      union all select 'stock_shortages', count(*) from events
        where type = 'stock_shortage' and created_at >= ${from} and created_at < ${to}
    ) m
    on conflict (day, metric) do update set value = excluded.value`);
}

async function quarantineAbnormal(ctx: Ctx): Promise<number> {
  const result = await ctx.db.execute(sql`
    update questions set status = 'quarantined'
    where status = 'active' and served_count >= ${ABNORMAL.minServed}
      and (correct_count * 100 < served_count * ${ABNORMAL.lowPercent}
        or correct_count * 100 > served_count * ${ABNORMAL.highPercent})`);
  return result.rowCount ?? 0;
}

async function flagAccuracyJumps(ctx: Ctx, day: string): Promise<number> {
  const from = startOfDoualaDay(day).toISOString();
  const to = startOfDoualaDay(addDays(day, 1)).toISOString();
  const result = await ctx.db.execute(sql`
    insert into integrity_flags (id, user_id, kind, details, created_at)
    select gen_random_uuid(), recent.user_id, 'accuracy_jump',
      jsonb_build_object('day', ${day}::text, 'answered', recent.answered, 'correct', recent.correct), ${ctx.now().toISOString()}
    from (
      select s.user_id, count(*) as answered, count(*) filter (where a.correct) as correct
      from answers a join quiz_sessions s on s.id = a.session_id
      where a.created_at >= ${from} and a.created_at < ${to}
      group by s.user_id
    ) recent
    join (select user_id, sum(answered) as answered, sum(correct) as correct from course_stats group by user_id) life
      on life.user_id = recent.user_id
    where recent.answered >= ${JUMP.minAnswers}
      and recent.correct * 100 >= recent.answered * ${JUMP.nowPercent}
      and life.answered - recent.answered >= ${JUMP.minAnswers}
      and (life.correct - recent.correct) * 100 <= (life.answered - recent.answered) * ${JUMP.beforePercent}
      and not exists (select 1 from integrity_flags f
        where f.user_id = recent.user_id and f.kind = 'accuracy_jump' and f.details->>'day' = ${day}::text)`);
  return result.rowCount ?? 0;
}

async function prune(ctx: Ctx): Promise<void> {
  const before = (days: number) => new Date(ctx.now().getTime() - days * DAY_MS).toISOString();
  await ctx.db.execute(sql`delete from events where created_at < ${before(RETENTION.events)}`);
  await ctx.db.execute(sql`delete from answers where created_at < ${before(RETENTION.answers)}`);
  await ctx.db.execute(sql`delete from job_runs where started_at < ${before(RETENTION.jobRuns)}`);
  await ctx.db.execute(sql`delete from ai_usage where day < ${before(RETENTION.aiUsage).slice(0, 10)}`);
}

export async function rollup(ctx: Ctx) {
  const yesterday = addDays(doualaDate(ctx.now()), -1);
  await aggregate(ctx, yesterday);
  const flagged = await flagAccuracyJumps(ctx, yesterday);
  const quarantined = await quarantineAbnormal(ctx);
  await prune(ctx);
  return { day: yesterday, flagged, quarantined };
}
