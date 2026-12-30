import { route } from '../../core/http.js';
import { bootstrap } from './schema.js';
import * as service from './service.js';

export const catalogueRoutes = [
  route({
    method: 'get', path: '/v1/bootstrap', tag: 'Catalogue', auth: 'optional', response: bootstrap,
    summary: 'Config, courses, facts, progress and minimum app version',
    handler: (ctx, { userId }) => service.bootstrap(ctx, userId),
  }),
];
