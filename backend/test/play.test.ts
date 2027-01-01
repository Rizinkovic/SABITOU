import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DAY_MS } from '../src/core/time.js';
import { levelProgress, questions, seenQuestions, userTotals } from '../src/db/schema.js';
import { ensureWeek, closeEndedWeeks } from '../src/modules/competition/week.js';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { addQuestions, again, type Harness, player, playSession, setup, START } from './helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await setup();
  await addQuestions(h, 'FINANCIAL_MARKETS', 1, 80);
  await addQuestions(h, 'GENERAL_ECONOMICS', 1, 20);
});
afterAll(() => h.close());

const start = (p: Awaited<ReturnType<typeof player>>, level = 1) => p.api.post('/v1/quiz/sessions')
  .send({ clientUuid: crypto.randomUUID(), courseCode: 'FINANCIAL_MARKETS', level });

describe('quiz', () => {
  it('sends two questions at a time, without answers', async () => {
    const p = await player(h, 'looker');
    const { body } = await start(p).expect(201);
    expect(body).toMatchObject({ total: 5, answered: 0, level: 1 });
    expect(body.questions).toHaveLength(2);
    expect(JSON.stringify(body)).not.toMatch(/correct|explanation/i);
  });

  it('locks levels and courses', async () => {
    const p = await player(h, 'eager');
    await start(p, 2).expect(403, /LEVEL_LOCKED/);
    await p.api.post('/v1/quiz/sessions').send({ clientUuid: crypto.randomUUID(), courseCode: 'CALCULUS', level: 1 })
      .expect(403, /COURSE_NOT_AVAILABLE/);
  });

  it('pays points once: not on completing twice, not on a replay', async () => {
    const p = await player(h, 'scorer');
    const session = (await start(p).expect(201)).body;
    const first = await playSession(h, p, session, 4);
    expect(first).toMatchObject({ correct: 4, total: 5, passed: true, pointsAwarded: 4 });
    const repeat = await p.api.post(`/v1/quiz/sessions/${session.sessionId}/complete`).expect(200);
    expect(repeat.body).toEqual(first);
    const replay = await playSession(h, p, (await start(p).expect(201)).body, 5);
    expect(replay).toMatchObject({ passed: true, pointsAwarded: 0 });
    expect((await p.api.get('/v1/me')).body).toMatchObject({ points: 4, highestLevel: 1 });
    const stats = (await p.api.get('/v1/me/stats').expect(200)).body;
    expect(stats).toMatchObject({ streakDays: 1 });
    expect(stats.week.at(-1).answered).toBe(10);
  });

  it('handles double submits, order and late answers', async () => {
    const p = await player(h, 'racer');
    const session = (await start(p).expect(201)).body;
    const url = `/v1/quiz/sessions/${session.sessionId}/answers`;
    const answer = (index: number, choiceId: string) =>
      p.api.post(url).send({ index, choiceId, shownAt: h.ctx.now().toISOString() });

    await answer(1, 'a').expect(409, /OUT_OF_ORDER/);
    h.clock.advance(1000);
    const shownAt = h.ctx.now().toISOString();
    const both = await Promise.all([0, 1].map(() => p.api.post(url).send({ index: 0, choiceId: 'a', shownAt })));
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both.map((r) => r.body.score)).toEqual([1, 1]);
    await answer(0, 'b').expect(409, /ALREADY_ANSWERED/);
    await p.api.post(`/v1/quiz/sessions/${session.sessionId}/complete`).expect(409, /SESSION_INCOMPLETE/);

    h.clock.advance(20_000);
    const late = await p.api.post(url).send({ index: 1, choiceId: 'a', shownAt: new Date(START).toISOString() }).expect(200);
    expect(late.body).toMatchObject({ correct: false, timedOut: true, correctOptionId: 'a' });
    expect(late.body.upcoming).not.toBeNull();
  });

  it('cancels the level when the player leaves the app', async () => {
    const p = await player(h, 'quitter');
    const session = (await start(p).expect(201)).body;
    await p.api.post('/v1/integrity/events').send({ type: 'app_backgrounded', sessionId: session.sessionId }).expect(204);
    await p.api.post(`/v1/quiz/sessions/${session.sessionId}/complete`).expect(409, /SESSION_CLOSED/);
  });

  it('quarantines a question after reports from three players', async () => {
    const reporters = [await player(h, 'rep1'), await player(h, 'rep2'), await player(h, 'rep3')];
    const id = (await h.ctx.db.select().from(questions).limit(1))[0]!.id;
    await reporters[0]!.api.post(`/v1/questions/${id}/report`).send({ reason: 'ambiguous' }).expect(404);
    for (const p of reporters) {
      await h.ctx.db.insert(seenQuestions).values({ userId: p.id, questionId: id });
      await p.api.post(`/v1/questions/${id}/report`).send({ reason: 'ambiguous' }).expect(204);
    }
    expect((await h.ctx.db.select().from(questions).where(eq(questions.id, id)))[0]!.status).toBe('quarantined');
  });
});

describe('offline packs', () => {
  const attemptFor = (pack: { token: string; questions: { id: string }[] }, clientUuid = crypto.randomUUID(), ms = 3000) => ({
    clientUuid, packToken: pack.token, completedAt: h.ctx.now().toISOString(),
    answers: pack.questions.map((q) => ({ questionId: q.id, choiceId: 'a', elapsedMs: ms })),
  });
  const packsFor = async (p: Awaited<ReturnType<typeof player>>) =>
    (await p.api.get('/v1/quiz/packs?courseCode=FINANCIAL_MARKETS').expect(200)).body.packs;

  it('regrades synced levels and awards them once, in level order', async () => {
    const p = await player(h, 'offline');
    const packs = await packsFor(p);
    expect(packs.map((x: { level: number }) => x.level)).toEqual([1, 2, 3]);
    h.clock.advance(60_000);
    const attempts = [attemptFor(packs[1]), attemptFor(packs[0])];
    const first = (await p.api.post('/v1/sync').send({ attempts }).expect(200)).body.results;
    expect(first.map((r: { status: string }) => r.status)).toEqual(['accepted', 'accepted']);
    const second = (await p.api.post('/v1/sync').send({ attempts }).expect(200)).body.results;
    expect(second).toEqual(first);
    expect((await p.api.get('/v1/me')).body).toMatchObject({ points: 10, stars: 0, highestLevel: 2 });
  });

  it('rejects forged, too fast and expired attempts', async () => {
    let p = await player(h, 'cheat');
    const [pack] = await packsFor(p);
    h.clock.advance(60_000);
    const send = async (attempt: object) =>
      (await p.api.post('/v1/sync').send({ attempts: [attempt] }).expect(200)).body.results[0];
    const [body, signature] = pack.token.split('.');
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    const forged = `${Buffer.from(JSON.stringify({ ...claims, level: 9 })).toString('base64url')}.${signature}`;
    expect((await send({ ...attemptFor(pack), packToken: forged })).code).toBe('PACK_INVALID');
    expect((await send(attemptFor(pack, crypto.randomUUID(), 50))).code).toBe('IMPLAUSIBLE_ATTEMPT');
    h.clock.advance(8 * DAY_MS);
    p = await again(h, p);
    expect((await send(attemptFor(pack))).code).toBe('PACK_EXPIRED');
    expect(await h.ctx.db.select().from(levelProgress).where(eq(levelProgress.userId, p.id))).toHaveLength(0);
    h.clock.set(START);
  });
});

describe('competition', () => {
  beforeAll(async () => {
    for (const course of ['CORPORATE_FINANCE', 'ECONOMETRICS', 'GAME_THEORY']) await addQuestions(h, course, 1, 30);
    await ensureWeek(h.ctx, DEFAULT_CONFIG, '2027-01-04');
  });

  it('allows one attempt per open round and pays 30 stars for a perfect one', async () => {
    const p = await player(h, 'champion');
    const week = (await p.api.get('/v1/competition/week').expect(200)).body;
    expect(week.rounds.map((r: { state: string }) => r.state)).toEqual(['open', 'open', 'open', 'locked', 'locked']);
    await p.api.post(`/v1/competition/rounds/${week.rounds[3].id}/start`).send({ clientUuid: crypto.randomUUID() })
      .expect(409, /ROUND_LOCKED/);
    const url = `/v1/competition/rounds/${week.rounds[0].id}/start`;
    const session = (await p.api.post(url).send({ clientUuid: crypto.randomUUID() }).expect(201)).body;
    await p.api.post(url).send({ clientUuid: crypto.randomUUID() }).expect(409, /ROUND_ALREADY_STARTED/);
    expect(await playSession(h, p, session, 10)).toMatchObject({ starsAwarded: 30, passed: true });

    const board = (await p.api.get('/v1/leaderboards?scope=weekly').expect(200)).body;
    expect(board).toMatchObject({ league: 'NOOB', domainCode: 'FIN', me: { stars: 30 }, topPercent: null });
    expect(JSON.stringify(board)).not.toMatch(/isBot/);
  });

  it('gives nothing for a round left unfinished when the week closes', async () => {
    const p = await player(h, 'sleeper');
    const week = (await p.api.get('/v1/competition/week').expect(200)).body;
    await p.api.post(`/v1/competition/rounds/${week.rounds[0].id}/start`).send({ clientUuid: crypto.randomUUID() }).expect(201);
    h.clock.set(new Date('2027-01-11T00:05:00+01:00'));
    expect(await closeEndedWeeks(h.ctx)).toBe(1);
    expect(await closeEndedWeeks(h.ctx)).toBe(0);
    expect((await h.ctx.db.select().from(userTotals).where(eq(userTotals.userId, p.id)))[0]!.stars).toBe(0);
    h.clock.set(START);
  });
});
