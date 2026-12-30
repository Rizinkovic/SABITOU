import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { weekStartOf } from '../../core/time.js';
import { LEAGUES } from '../../domain/rules.js';
import { rankOf, type Scope, topOfGroup, topPercent } from './ranking.js';
import { totalsOf } from './visibility.js';

const BOARD_SIZE = 100;

/** Only the requester's own league: there is no parameter that could ask for another. */
export async function leaderboard(ctx: Ctx, userId: string, scope: Scope) {
  const config = await loadConfig(ctx.db);
  const totals = await totalsOf(ctx.db, userId);
  const group = { league: totals.league, domainCode: totals.domainCode! };
  const weekStart = weekStartOf(ctx.now());
  const [entries, me, percent] = await Promise.all([
    topOfGroup(ctx.db, scope, group, weekStart, BOARD_SIZE),
    rankOf(ctx.db, scope, group, weekStart, userId),
    topPercent(ctx.db, group, weekStart, userId, config.competition.percentileMinActive),
  ]);
  return {
    scope,
    league: LEAGUES[group.league]!,
    domainCode: group.domainCode,
    entries: entries.map((e) => ({
      rank: e.rank, userId: e.userId, username: e.username, avatarId: e.avatarId, colorId: e.colorId, stars: e.stars,
    })),
    me: me ? { rank: me.rank, stars: me.stars } : null,
    topPercent: percent,
  };
}
