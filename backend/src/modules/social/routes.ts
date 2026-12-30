import { route } from '../../core/http.js';
import { idParams } from '../../core/schemas.js';
import * as s from './schema.js';
import * as service from './service.js';

const tag = 'Social';
const writes = { name: 'social', max: 60, windowSec: 600 };

export const socialRoutes = [
  route({
    method: 'get', path: '/v1/users/search', tag, summary: 'Find players by username', auth: 'player',
    limit: { name: 'search', max: 30, windowSec: 60 }, query: s.searchQuery, response: s.userList,
    handler: (ctx, { userId, query }) => service.search(ctx, userId, query.q),
  }),
  route({
    method: 'get', path: '/v1/users/{id}', tag, summary: 'A player’s public profile', auth: 'player', params: idParams,
    response: s.userProfile, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.viewUser(ctx, userId, params.id),
  }),
  route({
    method: 'get', path: '/v1/friends', tag, summary: 'Friends and pending requests', auth: 'player', response: s.friends,
    handler: (ctx, { userId }) => service.listFriends(ctx, userId),
  }),
  route({
    method: 'get', path: '/v1/friends/recommendations', tag, summary: 'Suggested friends', auth: 'player',
    response: s.userList,
    handler: (ctx, { userId }) => service.recommend(ctx, userId),
  }),
  route({
    method: 'post', path: '/v1/friends/requests', tag, summary: 'Send a friend request', auth: 'player', limit: writes,
    body: s.targetBody, response: s.requestOutcome, errors: ['NOT_FOUND', 'CONFLICT'],
    handler: (ctx, { userId, body }) => service.sendRequest(ctx, userId, body.userId),
  }),
  route({
    method: 'post', path: '/v1/friends/requests/{id}/accept', tag, summary: 'Accept a request', auth: 'player',
    params: idParams, response: s.requestOutcome, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.acceptRequest(ctx, userId, params.id),
  }),
  route({
    method: 'delete', path: '/v1/friends/requests/{id}', tag, summary: 'Decline or withdraw a request', auth: 'player',
    params: idParams, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.removeRequest(ctx, userId, params.id),
  }),
  route({
    method: 'delete', path: '/v1/friends/{id}', tag, summary: 'Remove a friend', auth: 'player', params: idParams,
    errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.removeFriend(ctx, userId, params.id),
  }),
  route({
    method: 'post', path: '/v1/blocks', tag, summary: 'Block a player', auth: 'player', limit: writes, body: s.targetBody,
    errors: ['NOT_FOUND'],
    handler: (ctx, { userId, body }) => service.block(ctx, userId, body.userId),
  }),
  route({
    method: 'delete', path: '/v1/blocks/{id}', tag, summary: 'Unblock a player', auth: 'player', params: idParams,
    handler: (ctx, { userId, params }) => service.unblock(ctx, userId, params.id),
  }),
  route({
    method: 'post', path: '/v1/reports', tag, summary: 'Report a player', auth: 'player', limit: writes,
    body: s.reportBody, errors: ['NOT_FOUND'],
    handler: (ctx, { userId, body }) => service.report(ctx, userId, body),
  }),
];
