import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HOUR_MS } from '../src/core/time.js';
import { chatMessages, userTotals, weeklyScores } from '../src/db/schema.js';
import { again, type Harness, type Player, player, setup, START } from './helpers.js';

let h: Harness;
let low: Player;
let high: Player;
beforeAll(async () => {
  h = await setup();
  low = await player(h, 'lowly');
  high = await player(h, 'highflyer');
  await h.ctx.db.update(userTotals).set({ stars: 12_345, points: 999, league: 4 }).where(eq(userTotals.userId, high.id));
  await h.ctx.db.insert(weeklyScores).values({ weekStart: '2027-01-04', userId: high.id, stars: 77 });
});
afterAll(() => h.close());

describe('league visibility', () => {
  it('shows a higher-league player as a username and avatar only, everywhere', async () => {
    const search = (await low.api.get('/v1/users/search?q=highfl').expect(200)).body;
    expect(search.users[0]).toMatchObject({ username: 'highflyer', league: null });
    const profile = (await low.api.get(`/v1/users/${high.id}`).expect(200)).body;
    expect(profile.details).toBeNull();

    await low.api.post('/v1/friends/requests').send({ userId: high.id }).expect(200);
    const request = (await high.api.get('/v1/friends').expect(200)).body.incoming[0];
    await high.api.post(`/v1/friends/requests/${request.requestId}/accept`).expect(200);

    const responses = [
      search, profile,
      (await low.api.get('/v1/friends').expect(200)).body,
      (await low.api.get('/v1/friends/recommendations').expect(200)).body,
      (await low.api.get('/v1/leaderboards?scope=allTime').expect(200)).body,
      (await low.api.get('/v1/leaderboards?scope=weekly').expect(200)).body,
    ];
    for (const body of responses) expect(JSON.stringify(body)).not.toMatch(/12345|999|GOLD|"stars":77/);
    const recommended = responses[3].users as { league: string }[];
    expect(recommended.length).toBeGreaterThan(0);
    expect(recommended.every((u) => u.league === 'NOOB')).toBe(true);
  });

  it('lets the higher player see the lower one', async () => {
    expect((await high.api.get(`/v1/users/${low.id}`).expect(200)).body.details).toMatchObject({ league: 'NOOB' });
  });
});

describe('chat', () => {
  const send = (text: string, clientId = crypto.randomUUID()) =>
    low.api.post(`/v1/chat/${high.id}`).send({ clientId, text });

  it('stores ciphertext, delivers once and deletes on acknowledgement', async () => {
    const clientId = crypto.randomUUID();
    const sent = (await send('see you at eight', clientId).expect(201)).body;
    expect((await send('see you at eight', clientId).expect(201)).body.id).toBe(sent.id);
    const [stored] = await h.ctx.db.select().from(chatMessages);
    expect(stored!.bodyEncrypted).not.toContain('eight');
    const inbox = (await high.api.get('/v1/chat/inbox').expect(200)).body.messages;
    expect(inbox.map((m: { text: string }) => m.text)).toEqual(['see you at eight']);
    await low.api.post('/v1/chat/ack').send({ messageIds: [sent.id] }).expect(204);
    expect(await h.ctx.db.select().from(chatMessages)).toHaveLength(1);
    await high.api.post('/v1/chat/ack').send({ messageIds: [sent.id] }).expect(204);
    expect(await h.ctx.db.select().from(chatMessages)).toHaveLength(0);
  });

  it('expires unread messages after 24 hours and limits their length', async () => {
    await send('x'.repeat(501)).expect(400);
    await send('unread').expect(201);
    h.clock.advance(25 * HOUR_MS);
    high = await again(h, high);
    expect((await high.api.get('/v1/chat/inbox').expect(200)).body.messages).toEqual([]);
    expect(await h.ctx.db.select().from(chatMessages)).toHaveLength(0);
    h.clock.set(START);
  });

  it('ends friendship and chat on a block, and hides the blocker', async () => {
    low = await again(h, low);
    high = await again(h, high);
    await high.api.post('/v1/blocks').send({ userId: low.id }).expect(204);
    await send('hello?').expect(403);
    await low.api.get(`/v1/users/${high.id}`).expect(404);
    await low.api.post('/v1/friends/requests').send({ userId: high.id }).expect(404);
    expect((await low.api.get('/v1/users/search?q=highfl').expect(200)).body.users).toEqual([]);
  });
});
