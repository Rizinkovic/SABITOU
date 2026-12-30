import { sql } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';

export interface Group {
  league: number;
  domainCode: string;
}

export type Scope = 'weekly' | 'allTime';

export type Row = {
  rank: number; userId: string; username: string; avatarId: number; colorId: number; stars: number; isBot: boolean;
};

/** One league of one domain. Ties go to whoever reached the score first. */
const ranked = (scope: Scope, group: Group, weekStart: string) => {
  const score = scope === 'weekly'
    ? sql`weekly_scores s join users u on u.id = s.user_id join user_totals t on t.user_id = s.user_id
        where s.week_start = ${weekStart} and s.stars > 0 and`
    : sql`user_totals s join users u on u.id = s.user_id join user_totals t on t.user_id = s.user_id
        where s.stars > 0 and`;
  const reached = scope === 'weekly' ? sql`s.reached_at` : sql`s.stars_reached_at`;
  return sql`
    select (row_number() over (order by s.stars desc, ${reached}, u.id))::int as rank, u.id as "userId",
      u.username::text as username, u.avatar_id as "avatarId", u.color_id as "colorId",
      s.stars::int as stars, u.is_bot as "isBot"
    from ${score} t.league = ${group.league} and t.domain_code = ${group.domainCode} and u.status = 'active'`;
};

export async function topOfGroup(db: Executor, scope: Scope, group: Group, weekStart: string, limit: number) {
  return (await db.execute<Row>(sql`select * from (${ranked(scope, group, weekStart)}) r order by rank limit ${limit}`)).rows;
}

export async function rankOf(db: Executor, scope: Scope, group: Group, weekStart: string, userId: string) {
  return (await db.execute<Row>(sql`select * from (${ranked(scope, group, weekStart)}) r where r."userId" = ${userId}`)).rows[0];
}

/**
 * "Top N%" is only claimed when true: counted among real people who scored this week,
 * with at least `minActive` of them, and only for the top half.
 */
export async function topPercent(
  db: Executor, group: Group, weekStart: string, userId: string, minActive: number,
): Promise<number | null> {
  const [row] = (await db.execute<{ position: number; total: number }>(sql`
    select position, total from (
      select r."userId", (row_number() over (order by r.rank))::int as position, (count(*) over ())::int as total
      from (${ranked('weekly', group, weekStart)}) r where not r."isBot"
    ) real where real."userId" = ${userId}`)).rows;
  if (!row || row.total < minActive) return null;
  const percent = Math.ceil((row.position * 100) / row.total);
  return percent <= 50 ? percent : null;
}
