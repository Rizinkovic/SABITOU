import { route } from '../../core/http.js';
import { idParams } from '../../core/schemas.js';
import * as clashes from './clashes.js';
import * as matchmaking from './matchmaking.js';
import * as s from './schema.js';
import * as service from './service.js';

const tag = 'Matches';
const poll = { name: 'poll', max: 90, windowSec: 60 };

export const matchRoutes = [
  route({
    method: 'post', path: '/v1/matchmaking', tag, summary: 'Join the queue and poll it, every 1.5 s', auth: 'player',
    limit: poll, body: s.matchmakingBody, response: s.matchmaking,
    errors: ['COURSE_NOT_AVAILABLE', 'NOT_ENOUGH_QUESTIONS'],
    handler: (ctx, { userId, body }) => matchmaking.matchmake(ctx, userId, body.courseCode),
  }),
  route({
    method: 'delete', path: '/v1/matchmaking', tag, summary: 'Leave the queue', auth: 'player',
    handler: (ctx, { userId }) => matchmaking.leaveMatchmaking(ctx, userId),
  }),
  route({
    method: 'get', path: '/v1/matches/{id}', tag, summary: 'Current state; also the presence signal', auth: 'player',
    limit: poll, params: idParams, query: s.matchQuery, response: s.matchState, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params, query }) => service.getMatch(ctx, userId, params.id, query.language),
  }),
  route({
    method: 'post', path: '/v1/matches/{id}/answers', tag, summary: 'Answer the open question', auth: 'player',
    limit: { name: 'match-answer', max: 60, windowSec: 60 }, params: idParams, body: s.answerBody, response: s.answerResult,
    errors: ['NOT_FOUND', 'MATCH_CLOSED', 'QUESTION_NOT_OPEN', 'ALREADY_ANSWERED'],
    handler: (ctx, { userId, params, body }) => service.answerMatch(ctx, userId, params.id, body),
  }),
  route({
    method: 'post', path: '/v1/clashes', tag, summary: 'Challenge a friend', auth: 'player',
    limit: { name: 'clash', max: 20, windowSec: 600 }, body: s.clashBody, status: 201, response: s.matchState,
    errors: ['FORBIDDEN', 'COURSE_NOT_AVAILABLE', 'NOT_ENOUGH_QUESTIONS'],
    handler: (ctx, { userId, body }) => clashes.challenge(ctx, userId, body),
  }),
  route({
    method: 'get', path: '/v1/clashes', tag, summary: 'Open challenges, sent and received', auth: 'player',
    response: s.clashList,
    handler: (ctx, { userId }) => clashes.listClashes(ctx, userId),
  }),
  route({
    method: 'post', path: '/v1/clashes/{id}/accept', tag, summary: 'Start your turn of a challenge', auth: 'player',
    params: idParams, query: s.matchQuery, response: s.matchState, errors: ['NOT_FOUND', 'MATCH_CLOSED'],
    handler: (ctx, { userId, params, query }) => clashes.accept(ctx, userId, params.id, query.language),
  }),
];
