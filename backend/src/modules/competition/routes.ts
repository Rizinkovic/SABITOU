import { route } from '../../core/http.js';
import { idParams } from '../../core/schemas.js';
import { sessionView } from '../quiz/schema.js';
import * as s from './schema.js';
import * as service from './service.js';

export const competitionRoutes = [
  route({
    method: 'get', path: '/v1/competition/week', tag: 'Competition', summary: 'This week’s rounds and scores',
    auth: 'player', response: s.week,
    handler: (ctx, { userId }) => service.currentWeek(ctx, userId),
  }),
  route({
    method: 'post', path: '/v1/competition/rounds/{id}/start', tag: 'Competition', auth: 'player', params: idParams,
    summary: 'Start a round; answer and complete it through the quiz session endpoints', status: 201,
    body: s.startBody, response: sessionView, errors: ['NOT_FOUND', 'ROUND_LOCKED', 'ROUND_ALREADY_STARTED'],
    handler: (ctx, { userId, params, body }) => service.startRound(ctx, userId, params.id, body),
  }),
];
