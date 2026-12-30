import { route } from '../../core/http.js';
import * as s from './schema.js';
import * as service from './service.js';

const tag = 'Chat';

export const chatRoutes = [
  route({
    method: 'get', path: '/v1/chat/inbox', tag, summary: 'Undelivered messages', auth: 'player',
    limit: { name: 'inbox', max: 60, windowSec: 60 }, response: s.inbox,
    handler: (ctx, { userId }) => service.inbox(ctx, userId),
  }),
  // Declared before /chat/{friendId} so that "ack" is not read as a friend id.
  route({
    method: 'post', path: '/v1/chat/ack', tag, summary: 'Confirm delivery, which deletes the messages', auth: 'player',
    body: s.ackBody,
    handler: (ctx, { userId, body }) => service.acknowledge(ctx, userId, body.messageIds),
  }),
  route({
    method: 'post', path: '/v1/chat/{friendId}', tag, summary: 'Send a message to a friend', auth: 'player',
    limit: { name: 'chat', max: 30, windowSec: 60 }, params: s.friendParams, body: s.sendBody, status: 201,
    response: s.message, errors: ['FORBIDDEN'],
    handler: (ctx, { userId, params, body }) => service.send(ctx, userId, params.friendId, body),
  }),
];
