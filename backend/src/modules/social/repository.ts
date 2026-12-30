import { and, eq, or, sql } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';
import { friendRequests, friendships, users, userTotals } from '../../db/schema.js';

export const pair = (a: string, b: string) => (a < b ? { userLow: a, userHigh: b } : { userLow: b, userHigh: a });

export async function areFriends(db: Executor, a: string, b: string): Promise<boolean> {
  const { userLow, userHigh } = pair(a, b);
  const rows = await db.select().from(friendships)
    .where(and(eq(friendships.userLow, userLow), eq(friendships.userHigh, userHigh)));
  return rows.length > 0;
}

const card = {
  id: users.id, username: users.username, avatarId: users.avatarId, colorId: users.colorId,
  league: userTotals.league, stars: userTotals.stars,
};

export const findVisible = async (db: Executor, id: string) =>
  (await db.select({
    ...card, isBot: users.isBot, bio: users.bio, birthDate: users.birthDate, domainCode: users.domainCode,
    points: userTotals.points,
  }).from(users).innerJoin(userTotals, eq(userTotals.userId, users.id))
    .where(and(eq(users.id, id), eq(users.status, 'active'))))[0];

export const friendsOf = (db: Executor, userId: string) =>
  db.select(card).from(friendships)
    .innerJoin(users, or(
      and(eq(friendships.userLow, userId), eq(users.id, friendships.userHigh)),
      and(eq(friendships.userHigh, userId), eq(users.id, friendships.userLow)),
    ))
    .innerJoin(userTotals, eq(userTotals.userId, users.id))
    .where(eq(users.status, 'active'))
    .orderBy(users.username);

export const requestsOf = (db: Executor, userId: string, direction: 'incoming' | 'outgoing') => {
  const [mine, theirs] = direction === 'incoming'
    ? [friendRequests.toUser, friendRequests.fromUser]
    : [friendRequests.fromUser, friendRequests.toUser];
  return db.select({ requestId: friendRequests.id, ...card }).from(friendRequests)
    .innerJoin(users, eq(users.id, theirs))
    .innerJoin(userTotals, eq(userTotals.userId, users.id))
    .where(and(eq(mine, userId), eq(users.status, 'active')))
    .orderBy(friendRequests.createdAt);
};

const notBlocked = (userId: string) => sql`not exists (select 1 from blocks b
  where (b.blocker_id = ${userId} and b.blocked_id = u.id) or (b.blocked_id = ${userId} and b.blocker_id = u.id))`;

export type Found = { id: string; username: string; avatarId: number; colorId: number; league: number };

export async function searchByUsername(db: Executor, userId: string, term: string): Promise<Found[]> {
  const escaped = term.replace(/[\\%_]/g, '\\$&');
  return (await db.execute<Found>(sql`
    select u.id, u.username::text as username, u.avatar_id as "avatarId", u.color_id as "colorId", t.league
    from users u join user_totals t on t.user_id = u.id
    where u.status = 'active' and u.id <> ${userId} and ${notBlocked(userId)}
      and (u.username::text ilike ${`%${escaped}%`} or u.username::text % ${term})
    order by (u.username = ${term}) desc, similarity(u.username::text, ${term}) desc, u.username
    limit 20`)).rows;
}

/** Same or lower league only, ranked by shared domain, mutual friends, closeness and recent activity. */
export async function recommendations(db: Executor, userId: string, activeSince: Date): Promise<Found[]> {
  return (await db.execute<Found>(sql`
    with me as (
      select u.domain_code, t.league, t.stars, t.points
      from users u join user_totals t on t.user_id = u.id where u.id = ${userId}
    ), mine as (
      select case when user_low = ${userId} then user_high else user_low end as id
      from friendships where user_low = ${userId} or user_high = ${userId}
    ), mutual as (
      select case when f.user_low = m.id then f.user_high else f.user_low end as id, count(*) as shared
      from mine m join friendships f on f.user_low = m.id or f.user_high = m.id
      group by 1
    )
    select u.id, u.username::text as username, u.avatar_id as "avatarId", u.color_id as "colorId", t.league
    from users u
    join user_totals t on t.user_id = u.id
    cross join me
    left join mutual on mutual.id = u.id
    where u.status = 'active' and u.id <> ${userId} and t.league <= me.league and ${notBlocked(userId)}
      and u.id not in (select id from mine)
      and not exists (select 1 from friend_requests r
        where (r.from_user = ${userId} and r.to_user = u.id) or (r.to_user = ${userId} and r.from_user = u.id))
    order by
      (u.domain_code = me.domain_code)::int * 100
      + coalesce(mutual.shared, 0) * 20
      + 30.0 / (1 + abs(t.stars - me.stars) / 100.0)
      + 20.0 / (1 + abs(t.points - me.points) / 100.0)
      + (u.last_active_at > ${activeSince.toISOString()})::int * 25 desc,
      u.id
    limit 20`)).rows;
}
