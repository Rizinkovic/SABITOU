import { route } from '../../core/http.js';
import * as s from './schema.js';
import * as service from './service.js';

export const leagueRoutes = [
  route({
    method: 'get', path: '/v1/leaderboards', tag: 'Rankings', summary: 'Own league and domain only', auth: 'player',
    query: s.leaderboardQuery, response: s.leaderboard,
    handler: (ctx, { userId, query }) => service.leaderboard(ctx, userId, query.scope),
  }),
];
