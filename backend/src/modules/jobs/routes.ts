import { z } from 'zod';
import { route } from '../../core/http.js';
import { JOBS, type JobName, heartbeat, runJob } from './service.js';

const names = Object.keys(JOBS) as [JobName, ...JobName[]];

export const jobRoutes = [
  route({
    method: 'post', path: '/internal/jobs/{name}', tag: 'Jobs', summary: 'Run a scheduled job', auth: 'job',
    params: z.strictObject({ name: z.enum(names) }),
    response: z.strictObject({ job: z.enum(names), skipped: z.boolean(), details: z.record(z.string(), z.unknown()).nullable() }),
    handler: (ctx, { params }) => runJob(ctx, params.name),
  }),
  route({
    method: 'get', path: '/internal/jobs/health', tag: 'Jobs', summary: 'Fails when a job is overdue', auth: 'job',
    response: z.strictObject({ ok: z.literal(true) }), errors: ['SERVICE_UNAVAILABLE'],
    handler: (ctx) => heartbeat(ctx),
  }),
];
