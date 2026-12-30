import { readFileSync } from 'node:fs';
import SwaggerParser from '@apidevtools/swagger-parser';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { openApiDocument } from '../src/core/openapi.js';
import { questions, questionTexts } from '../src/db/schema.js';
import { JOBS } from '../src/modules/jobs/service.js';
import { generateBatch } from '../src/modules/questions/generator.js';
import { AiRateLimited } from '../src/modules/questions/groq.js';
import { ROUTES } from '../src/routes.js';
import { client, type Harness, setup } from './helpers.js';

let h: Harness;
beforeAll(async () => { h = await setup(); });
afterAll(() => h.close());

const side = (stem: string) => ({
  text: stem, explanation: 'Because.',
  options: [{ id: 'a', text: 'Right' }, { id: 'b', text: 'No 1' }, { id: 'c', text: 'No 2' }, { id: 'd', text: 'No 3' }],
});
const item = (stem: string) => ({
  en: side(stem), fr: side(`FR ${stem}`), correctId: 'a', difficulty: 1, timeLimitSec: 10, calculation: null,
});
const slot = { courseCode: 'ALGORITHMS', band: 1, urgent: false };

describe('question pipeline', () => {
  const stems = ['Which structure is first in, first out?', 'What does binary search require of a list?', 'Name the worst case of bubble sort.'];

  it('publishes only what the second model solves the same way, and drops duplicates', async () => {
    h.ai.handler = async ({ schemaName, user }) => {
      if (schemaName === 'questions') return { content: { questions: stems.map(item) }, tokens: 900 };
      expect(user).not.toContain('correctId');
      const verdict = (index: number, answerId: string) => ({ index, answerId, ambiguous: false, translationOk: true });
      return { content: { verdicts: [verdict(0, 'a'), verdict(1, 'b'), verdict(2, 'a')] }, tokens: 300 };
    };
    expect(await generateBatch(h.ctx, DEFAULT_CONFIG, slot)).toEqual({ accepted: 2, rejected: 1 });
    for (const row of await h.ctx.db.select().from(questionTexts)) {
      expect(row.options.find((o) => o.id === row.correctId)!.text).toBe('Right');
    }
    const again = await generateBatch(h.ctx, DEFAULT_CONFIG, slot);
    expect(again.accepted).toBeLessThanOrEqual(1);
    const rows = await h.ctx.db.select().from(questions).where(eq(questions.courseCode, 'ALGORITHMS'));
    expect(new Set(rows.map((r) => r.contentHash)).size).toBe(rows.length);
  });

  it('stops when rate limited or out of quota', async () => {
    h.ai.handler = async () => { throw new AiRateLimited(3600); };
    expect((await generateBatch(h.ctx, DEFAULT_CONFIG, slot)).stopped).toBe('rate_limited');
    expect((await generateBatch(h.ctx, DEFAULT_CONFIG, slot)).stopped).toBe('quota');
    h.clock.advance(3_601_000);
    const spent = { ...DEFAULT_CONFIG, ai: { ...DEFAULT_CONFIG.ai, requestsPerDay: 1 } };
    expect((await generateBatch(h.ctx, spent, slot)).stopped).toBe('quota');
  });
});

describe('jobs', () => {
  const run = (name: string) => client(h).post(`/internal/jobs/${name}`).set('x-job-secret', h.ctx.env.JOB_SECRET);

  it('needs the secret', async () => {
    await client(h).post('/internal/jobs/cleanup').expect(401);
    await client(h).post('/internal/jobs/cleanup').set('x-job-secret', 'wrong').expect(401);
  });

  it('runs every job twice without harm, then reports a healthy heartbeat', async () => {
    h.ai.handler = async () => { throw new AiRateLimited(1); };
    await client(h).get('/internal/jobs/health').set('x-job-secret', h.ctx.env.JOB_SECRET).expect(503);
    for (const name of Object.keys(JOBS)) {
      for (let i = 0; i < 2; i++) await run(name).expect(200);
    }
    await client(h).get('/internal/jobs/health').set('x-job-secret', h.ctx.env.JOB_SECRET).expect(200);
  });
});

describe('contract', () => {
  it('has a valid OpenAPI document that matches the committed file', async () => {
    const document = openApiDocument(ROUTES);
    const committed = readFileSync(new URL('../../docs/openapi.yaml', import.meta.url), 'utf8');
    expect(parse(committed)).toEqual(parse(stringify(document, { aliasDuplicateObjects: false })));
    await SwaggerParser.validate(structuredClone(document) as never);
  });

  it('returns codes, never prose, for unknown routes and bad bodies', async () => {
    const missing = await client(h).get('/v1/nothing').expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    const bad = await client(h).post('/v1/auth/email/request').set('content-type', 'application/json').send('{').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    await client(h).post('/v1/auth/email/request').send({ email: 'a@b.co', extra: 1 }).expect(400);
  });

  it('rate limits sign-in attempts', async () => {
    const api = client(h);
    let status = 0;
    for (let i = 0; i < 90 && status !== 429; i++) status = (await api.post('/v1/auth/logout').send({ refreshToken: 'x'.repeat(30) })).status;
    expect(status).toBe(429);
  });
});
