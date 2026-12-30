import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { pino } from 'pino';
import request from 'supertest';
import { uuidv7 } from 'uuidv7';
import { createApp } from '../src/app.js';
import type { Ctx } from '../src/core/context.js';
import { createDb } from '../src/db/client.js';
import { questions, questionTexts } from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import type { Mail } from '../src/modules/auth/mailer.js';
import type { AiClient } from '../src/modules/questions/groq.js';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://sab:sab@localhost:5432/sabitou_test';

/** A Wednesday at noon in Douala. */
export const START = new Date('2027-01-06T11:00:00Z');

export async function setup() {
  const { db, pool } = createDb(DATABASE_URL, 10);
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public`);
  await migrate(db, { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });

  let time = START.getTime();
  const clock = {
    advance: (ms: number) => { time += ms; },
    set: (date: Date) => { time = date.getTime(); },
  };
  const mails: { to: string; mail: Mail }[] = [];
  const pushes: { token: string; data: Record<string, string> }[] = [];
  const ai: { handler: AiClient } = { handler: async () => { throw new Error('unexpected AI call'); } };
  let seedValue = 7;

  const ctx: Ctx = {
    db,
    env: {
      NODE_ENV: 'test', PORT: 0, DATABASE_URL, JWT_SECRET: 'j'.repeat(32),
      FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), PACK_SIGNING_KEY: 'p'.repeat(32),
      JOB_SECRET: 's'.repeat(32), APP_LINK_URL: 'https://sabitou.example/auth',
    },
    log: pino({ level: 'silent' }),
    now: () => new Date(time),
    // Deterministic, so that bot behaviour and shuffles repeat between runs.
    random: () => ((seedValue = (seedValue * 48271) % 2147483647) / 2147483647),
    google: async (idToken) => ({ subject: idToken, email: `${idToken}@gmail.example` }),
    mailer: async (to, _language, mail) => { mails.push({ to, mail }); },
    push: async (token, data) => { pushes.push({ token, data }); return 'sent'; },
    ai: (input) => ai.handler(input),
  };
  await seed(db, ctx.random);
  return { ctx, app: createApp(ctx), clock, mails, pushes, ai, close: () => pool.end() };
}

export type Harness = Awaited<ReturnType<typeof setup>>;

let addresses = 0;

/** A client with its own address, so tests do not share rate limits. */
export function client(h: Harness, token?: string) {
  addresses++;
  const ip = `10.${(addresses >> 8) & 255}.${addresses & 255}.1`;
  const call = (method: 'get' | 'post' | 'patch' | 'delete') => (path: string) => {
    const pending = request(h.app)[method](path).set('x-forwarded-for', ip);
    return token ? pending.set('authorization', `Bearer ${token}`) : pending;
  };
  return { get: call('get'), post: call('post'), patch: call('patch'), delete: call('delete') };
}

export const tokenFromLastMail = (h: Harness): string => {
  const { mail } = h.mails.at(-1)!;
  if (mail.kind === 'email_changed') throw new Error('not a link');
  return new URL(mail.link).searchParams.get('token')!;
};

export async function signIn(h: Harness, email: string) {
  await client(h).post('/v1/auth/email/request').send({ email }).expect(202);
  const { body } = await client(h).post('/v1/auth/email/verify').send({ token: tokenFromLastMail(h) }).expect(200);
  return body as { accessToken: string; refreshToken: string; userId: string; onboarded: boolean };
}

/** An onboarded player. */
export async function player(h: Harness, username: string, domainCode = 'FIN') {
  const session = await signIn(h, `${username}@example.com`);
  const api = client(h, session.accessToken);
  await api.patch('/v1/me').send({
    name: username, sex: 'female', birthDate: '2000-03-15', phone: '+237690000000', country: 'CM',
    consents: { terms: true, privacy: true },
  }).expect(200);
  await api.patch('/v1/me/username').send({ username }).expect(200);
  const { body } = await api.patch('/v1/me/domain').send({ domainCode }).expect(200);
  if (!body.onboarded) throw new Error(`still missing ${body.missing}`);
  return { ...session, id: session.userId, username, api };
}

export type Player = Awaited<ReturnType<typeof player>>;

/** Access tokens last 15 minutes, so tests that move the clock far must sign in again. */
export async function again(h: Harness, who: Player): Promise<Player> {
  const session = await signIn(h, `${who.username}@example.com`);
  return { ...who, ...session, api: client(h, session.accessToken) };
}

/** Test questions whose correct answer is always option "a". */
export async function addQuestions(h: Harness, courseCode: string, band: number, count: number, status = 'active' as const) {
  for (let i = 0; i < count; i++) {
    const id = uuidv7();
    const key = randomUUID();
    await h.ctx.db.insert(questions).values({
      id, courseCode, band, difficulty: 1, timeLimitSec: 10, status, contentHash: key, model: 'test',
    });
    await h.ctx.db.insert(questionTexts).values((['en', 'fr'] as const).map((lang) => ({
      questionId: id, lang, text: `${lang} ${key}`, correctId: 'a', explanation: `${lang} because`,
      options: ['a', 'b', 'c', 'd'].map((option) => ({ id: option, text: `${lang} ${option}` })),
    })));
  }
}

/** Plays a whole quiz or competition session, answering the first `right` questions correctly. */
export async function playSession(h: Harness, who: Player, session: { sessionId: string; total: number }, right: number) {
  for (let index = 0; index < session.total; index++) {
    h.clock.advance(2000);
    await who.api.post(`/v1/quiz/sessions/${session.sessionId}/answers`).send({
      index, choiceId: index < right ? 'a' : 'b', shownAt: new Date(h.ctx.now().getTime() - 1500).toISOString(),
    }).expect(200);
  }
  const { body } = await who.api.post(`/v1/quiz/sessions/${session.sessionId}/complete`).expect(200);
  return body;
}
