import { z } from 'zod';
import { route } from '../../core/http.js';
import { idParams, uuid } from '../../core/schemas.js';
import * as service from './service.js';

const tag = 'Integrity';

export const integrityRoutes = [
  route({
    method: 'post', path: '/v1/integrity/events', tag, summary: 'Report a client-side integrity event', auth: 'player',
    limit: { name: 'integrity', max: 60, windowSec: 600 },
    body: z.strictObject({
      type: z.enum(['app_backgrounded', 'screen_capture', 'overlay_detected', 'tampered_device']),
      sessionId: uuid.optional(),
    }),
    errors: ['NOT_FOUND'],
    handler: (ctx, { userId, body }) => service.recordEvent(ctx, userId, body),
  }),
  route({
    method: 'post', path: '/v1/questions/{id}/report', tag, summary: 'Report a faulty question', auth: 'player',
    limit: { name: 'question-report', max: 20, windowSec: 3600 }, params: idParams,
    body: z.strictObject({ reason: z.enum(['wrong_answer', 'ambiguous', 'translation', 'offensive', 'other']) }),
    errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params, body }) => service.reportQuestion(ctx, userId, params.id, body.reason),
  }),
];
