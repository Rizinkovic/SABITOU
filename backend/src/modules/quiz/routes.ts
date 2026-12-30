import { route } from '../../core/http.js';
import { idParams } from '../../core/schemas.js';
import * as offline from './offline.js';
import * as s from './schema.js';
import * as service from './service.js';

const tag = 'Quiz';
const answerLimit = { name: 'answer', max: 120, windowSec: 60 };

export const quizRoutes = [
  route({
    method: 'post', path: '/v1/quiz/sessions', tag, summary: 'Start a level', auth: 'player',
    limit: { name: 'session', max: 30, windowSec: 60 }, body: s.createSessionBody, status: 201, response: s.sessionView,
    errors: ['COURSE_NOT_AVAILABLE', 'LEVEL_LOCKED', 'NOT_ENOUGH_QUESTIONS'],
    handler: (ctx, { userId, body }) => service.createSession(ctx, userId, body),
  }),
  route({
    method: 'post', path: '/v1/quiz/sessions/{id}/answers', tag, summary: 'Grade one answer', auth: 'player',
    limit: answerLimit, params: idParams, body: s.answerBody, response: s.answerResult,
    errors: ['NOT_FOUND', 'SESSION_CLOSED', 'ALREADY_ANSWERED', 'OUT_OF_ORDER'],
    handler: (ctx, { userId, params, body }) => service.submitAnswer(ctx, userId, params.id, body),
  }),
  route({
    method: 'post', path: '/v1/quiz/sessions/{id}/complete', tag, summary: 'Finish and settle a session', auth: 'player',
    params: idParams, response: s.sessionResult, errors: ['NOT_FOUND', 'SESSION_CLOSED', 'SESSION_INCOMPLETE'],
    handler: (ctx, { userId, params }) => service.completeSession(ctx, userId, params.id),
  }),
  route({
    method: 'post', path: '/v1/quiz/sessions/{id}/cancel', tag, summary: 'Abandon a session', auth: 'player',
    params: idParams, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.cancelSession(ctx, userId, params.id),
  }),
  route({
    method: 'get', path: '/v1/quiz/packs', tag, summary: 'Signed packs for offline play', auth: 'player',
    limit: { name: 'packs', max: 20, windowSec: 86_400 }, query: s.packsQuery, response: s.packList,
    errors: ['COURSE_NOT_AVAILABLE', 'NOT_ENOUGH_QUESTIONS'],
    handler: (ctx, { userId, query }) => offline.buildPacks(ctx, userId, query.courseCode, query.language),
  }),
  route({
    method: 'post', path: '/v1/sync', tag, summary: 'Regrade offline attempts', auth: 'player',
    limit: { name: 'sync', max: 30, windowSec: 600 }, body: s.syncBody, response: s.syncResult,
    handler: (ctx, { userId, body }) => offline.sync(ctx, userId, body),
  }),
];
