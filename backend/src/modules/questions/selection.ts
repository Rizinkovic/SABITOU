import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';
import { weekStartOf } from '../../core/time.js';
import type { Executor } from '../../db/client.js';
import { events, type IssuedQuestion, seenQuestions } from '../../db/schema.js';

export interface SelectionRequest {
  courseCode: string;
  band: number;
  count: number;
  /** Prefer questions this player has not seen. */
  userId?: string;
  exclude?: string[];
}

/**
 * Unseen questions of the band first, then of lower bands, then the longest-unseen ones.
 * Only verified, active questions are ever returned, and this week's competition set is held back.
 */
export async function selectQuestions(ctx: Ctx, db: Executor, request: SelectionRequest): Promise<IssuedQuestion[]> {
  const exclude = request.exclude?.length
    ? sql`and q.id not in (${sql.join(request.exclude.map((id) => sql`${id}`), sql`, `)})`
    : sql``;
  const found = await db.execute<{ id: string; time_limit_sec: number; band: number }>(sql`
    select q.id, q.time_limit_sec, q.band
    from questions q
    left join seen_questions s on s.question_id = q.id and s.user_id = ${request.userId ?? null}
    where q.course_code = ${request.courseCode} and q.status = 'active' and q.band <= ${request.band}
      and not exists (
        select 1 from round_questions rq join rounds r on r.id = rq.round_id
        where rq.question_id = q.id and r.week_start >= ${weekStartOf(ctx.now())})
      ${exclude}
    order by (s.question_id is not null), q.band desc, s.seen_at, random()
    limit ${request.count}`);

  if (found.rows.length < request.count || found.rows.some((r) => r.band < request.band)) {
    ctx.log.warn({ course: request.courseCode, band: request.band }, 'question stock is low');
    await ctx.db.insert(events).values({
      id: uuidv7(), type: 'stock_shortage', data: { courseCode: request.courseCode, band: request.band }, createdAt: ctx.now(),
    });
  }
  if (found.rows.length < request.count) fail('NOT_ENOUGH_QUESTIONS');
  return found.rows.map((r) => ({ questionId: r.id, timeLimitSec: r.time_limit_sec }));
}

export async function markSeen(db: Executor, userId: string, issued: IssuedQuestion[], now: Date): Promise<void> {
  await db.insert(seenQuestions)
    .values(issued.map((i) => ({ userId, questionId: i.questionId, seenAt: now })))
    .onConflictDoUpdate({ target: [seenQuestions.userId, seenQuestions.questionId], set: { seenAt: now } });
}
