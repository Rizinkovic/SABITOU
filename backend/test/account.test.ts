import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog, users, userTotals } from '../src/db/schema.js';
import { DAY_MS } from '../src/core/time.js';
import { cleanup } from '../src/modules/jobs/cleanup.js';
import { again, client, type Harness, player, setup, signIn, START, tokenFromLastMail } from './helpers.js';

let h: Harness;
beforeAll(async () => { h = await setup(); });
afterAll(() => h.close());

describe('sign-in', () => {
  it('answers a link request the same way whether or not the account exists', async () => {
    await signIn(h, 'known@example.com');
    const known = await client(h).post('/v1/auth/email/request').send({ email: 'known@example.com' }).expect(202);
    const unknown = await client(h).post('/v1/auth/email/request').send({ email: 'nobody@example.com' }).expect(202);
    expect(known.body).toEqual(unknown.body);
  });

  it('accepts a link once, within 15 minutes', async () => {
    await client(h).post('/v1/auth/email/request').send({ email: 'once@example.com' }).expect(202);
    const token = tokenFromLastMail(h);
    await client(h).post('/v1/auth/email/verify').send({ token }).expect(200);
    await client(h).post('/v1/auth/email/verify').send({ token }).expect(401);

    await client(h).post('/v1/auth/email/request').send({ email: 'late@example.com' }).expect(202);
    const late = tokenFromLastMail(h);
    h.clock.advance(16 * 60_000);
    const { body } = await client(h).post('/v1/auth/email/verify').send({ token: late }).expect(401);
    expect(body.error).toEqual({ code: 'TOKEN_INVALID', requestId: expect.any(String) });
  });

  it('rotates refresh tokens and ends the session when an old one returns', async () => {
    const first = await signIn(h, 'rotate@example.com');
    const second = (await client(h).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200)).body;
    await client(h).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    await client(h).post('/v1/auth/refresh').send({ refreshToken: second.refreshToken }).expect(401);
    await client(h, second.accessToken).get('/v1/me').expect(401);
  });

  it('stops an access token at logout and links Google to the same account by email', async () => {
    const session = await signIn(h, 'both@gmail.example');
    await client(h).post('/v1/auth/logout').send({ refreshToken: session.refreshToken }).expect(204);
    await client(h, session.accessToken).get('/v1/me').expect(401);
    const google = await client(h).post('/v1/auth/google').send({ idToken: 'both' }).expect(200);
    expect(google.body.userId).toBe(session.userId);
  });
});

describe('sign-up and profile', () => {
  it('stays in onboarding until every field and consent is there', async () => {
    const session = await signIn(h, 'teen@example.com');
    const api = client(h, session.accessToken);
    await api.get('/v1/friends').expect(403);
    await api.patch('/v1/me').send({ birthDate: '2015-01-01' }).expect(403, /AGE_RESTRICTED/);
    const { body } = await api.patch('/v1/me').send({
      name: 'Teen', sex: 'male', birthDate: '2012-06-01', phone: '+237699999999', country: 'CM',
      consents: { terms: true, privacy: true },
    }).expect(200);
    await api.patch('/v1/me').send({ birthDate: '1990-01-01' }).expect(409, /BIRTH_DATE_LOCKED/);
    expect(body.missing).toEqual(['username', 'domainCode', 'parental']);
    await api.patch('/v1/me/username').send({ username: 'teen_14' }).expect(200);
    await api.patch('/v1/me/domain').send({ domainCode: 'CS' }).expect(200);
    const done = await api.patch('/v1/me').send({ consents: { parental: true } }).expect(200);
    expect(done.body).toMatchObject({ onboarded: true, missing: [], phone: '+237699999999', sign: 'GEMINI', league: 'NOOB' });
    const [stored] = await h.ctx.db.select().from(users).where(eq(users.id, session.userId));
    expect(stored!.phoneEncrypted).not.toContain('699999999');
  });

  it('keeps usernames unique whatever the case, with one change per 90 days', async () => {
    let a = await player(h, 'Brice');
    const b = await player(h, 'Manka');
    await b.api.patch('/v1/me/username').send({ username: 'bRICE' }).expect(409, /USERNAME_TAKEN/);
    expect((await b.api.get('/v1/me/username-available?username=brice').expect(200)).body.available).toBe(false);
    await a.api.patch('/v1/me/username').send({ username: 'Brice2' }).expect(200);
    await a.api.patch('/v1/me/username').send({ username: 'Brice3' }).expect(409, /USERNAME_CHANGE_TOO_SOON/);
    h.clock.advance(91 * DAY_MS);
    a = { ...a, username: 'Brice', ...(await signIn(h, 'Brice@example.com')) };
    await client(h, a.accessToken).patch('/v1/me/username').send({ username: 'Brice3' }).expect(200);
    h.clock.set(START);
  });

  it('allows at most three additional courses', async () => {
    const p = await player(h, 'courses');
    await p.api.patch('/v1/me/courses').send({ courseCodes: ['BIOLOGY', 'ECONOMICS', 'INTRO_CS', 'GENERAL_HISTORY'] }).expect(400);
    await p.api.patch('/v1/me/courses').send({ courseCodes: ['CALCULUS'] }).expect(403, /COURSE_NOT_AVAILABLE/);
    const { body } = await p.api.patch('/v1/me/courses').send({ courseCodes: ['BIOLOGY', 'INTRO_CS'] }).expect(200);
    expect(body.courseCodes).toEqual(['BIOLOGY', 'INTRO_CS']);
  });

  it('erases progress on a domain change, only after signing in again', async () => {
    const p = await player(h, 'switcher');
    await h.ctx.db.update(userTotals).set({ points: 50, stars: 2500, league: 1 }).where(eq(userTotals.userId, p.id));
    await p.api.patch('/v1/me/domain').send({ domainCode: 'CS', confirm: true }).expect(401, /REAUTH_REQUIRED/);
    await p.api.patch('/v1/me/domain').send({ domainCode: 'CS', confirm: true, googleIdToken: 'someone-else' }).expect(401);
    await client(h).post('/v1/auth/email/request').send({ email: 'switcher@example.com' }).expect(202);
    const { body } = await p.api.patch('/v1/me/domain')
      .send({ domainCode: 'CS', confirm: true, emailToken: tokenFromLastMail(h) }).expect(200);
    expect(body).toMatchObject({ domainCode: 'CS', points: 0, stars: 0, league: 'NOOB' });
    const audit = await h.ctx.db.select().from(auditLog).where(eq(auditLog.actorId, p.id));
    expect(audit[0]!.details).toMatchObject({ from: 'FIN', to: 'CS', stars: 2500 });
  });

  it('confirms a new email from the new address and tells the old one', async () => {
    const p = await player(h, 'mover');
    await p.api.post('/v1/me/email').send({ email: 'known@example.com' }).expect(409);
    await p.api.post('/v1/me/email').send({ email: 'new@example.com' }).expect(202);
    expect(h.mails.at(-1)!.to).toBe('new@example.com');
    await p.api.post('/v1/me/email/confirm').send({ token: tokenFromLastMail(h) }).expect(200);
    expect(h.mails.at(-1)).toMatchObject({ to: 'mover@example.com', mail: { kind: 'email_changed' } });
  });

  it('disables a deleted account at once and purges it later', async () => {
    const p = await player(h, 'leaver');
    await p.api.delete('/v1/me').expect(204);
    await p.api.get('/v1/me').expect(401);
    await client(h).post('/v1/auth/email/request').send({ email: 'leaver@example.com' }).expect(202);
    await client(h).post('/v1/auth/email/verify').send({ token: tokenFromLastMail(h) }).expect(403);
    await cleanup(h.ctx);
    expect(await h.ctx.db.select().from(users).where(eq(users.id, p.id))).toHaveLength(1);
    h.clock.advance(15 * DAY_MS);
    expect((await cleanup(h.ctx)).purgedAccounts).toBe(1);
    expect(await h.ctx.db.select().from(users).where(eq(users.id, p.id))).toHaveLength(0);
    h.clock.set(START);
  });

  it('lists sessions and revokes one', async () => {
    const p = await player(h, 'devices');
    const other = await again(h, p);
    const { body } = await p.api.get('/v1/me/sessions').expect(200);
    expect(body.sessions).toHaveLength(2);
    const target = body.sessions.find((s: { current: boolean }) => !s.current);
    await p.api.delete(`/v1/me/sessions/${target.id}`).expect(204);
    await other.api.get('/v1/me').expect(401);
  });
});
