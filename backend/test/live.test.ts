import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ledger, userTotals } from '../src/db/schema.js';
import { addQuestions, type Harness, type Player, player, setup } from './helpers.js';

let h: Harness;
const COURSE = 'FINANCIAL_MARKETS';
beforeAll(async () => {
  h = await setup();
  await addQuestions(h, COURSE, 1, 200);
});
afterAll(() => h.close());

const join = (p: Player) => p.api.post('/v1/matchmaking').send({ courseCode: COURSE }).expect(200);
const state = async (p: Player, id: string) => (await p.api.get(`/v1/matches/${id}`).expect(200)).body;

/** Both players answer all ten questions; `a` is right every time and `b` never. */
async function playOut(matchId: string, players: [Player, string][]) {
  for (let index = 0; index < 10; index++) {
    const open = (await state(players[0]![0], matchId)).current;
    h.clock.advance(Math.max(Date.parse(open.opensAt) - h.ctx.now().getTime(), 0) + 1000);
    for (const [p, choiceId] of players) {
      await p.api.post(`/v1/matches/${matchId}/answers`).send({ index, choiceId }).expect(200);
    }
  }
}

async function pairUp(a: Player, b: Player): Promise<string> {
  await join(a);
  const second = (await join(b)).body;
  const first = (await join(a)).body;
  expect(first.matchId).toBe(second.matchId);
  return first.matchId;
}

describe('1 vs 1', () => {
  it('pairs two players who poll at the same moment into one match', async () => {
    const [a, b] = [await player(h, 'one'), await player(h, 'two')];
    const [x, y] = await Promise.all([join(a), join(b)]);
    const later = [(await join(a)).body, (await join(b)).body];
    const ids = new Set([x.body.matchId, y.body.matchId, ...later.map((r) => r.matchId)].filter(Boolean));
    expect(ids.size).toBe(1);
  });

  it('gives the winner 10 stars, at most three times a day against one opponent', async () => {
    const [a, b] = [await player(h, 'winner'), await player(h, 'loser')];
    for (let game = 0; game < 4; game++) {
      const id = await pairUp(a, b);
      await playOut(id, [[a, 'a'], [b, 'b']]);
      const done = await state(a, id);
      expect(done).toMatchObject({ state: 'finished', result: { winnerUserId: a.id, starsAwarded: game < 3 ? 10 : 0 } });
      h.clock.advance(30_000);
    }
    const [totals] = await h.ctx.db.select().from(userTotals).where(eq(userTotals.userId, a.id));
    expect(totals!.stars).toBe(30);
  });

  it('forfeits a player who disconnects for more than 20 seconds', async () => {
    const [a, b] = [await player(h, 'stays'), await player(h, 'drops')];
    const id = await pairUp(a, b);
    h.clock.advance(15_000);
    await state(a, id);
    h.clock.advance(10_000);
    const done = await state(a, id);
    expect(done).toMatchObject({ state: 'finished', result: { winnerUserId: a.id } });
    expect(done.players.find((p: { userId: string }) => p.userId === b.id).forfeited).toBe(true);
  });

  it('brings in an unlabelled computer opponent after a short wait', async () => {
    const p = await player(h, 'lonely');
    expect((await join(p)).body.status).toBe('waiting');
    let matched;
    for (let poll = 0; poll < 8 && !matched; poll++) {
      h.clock.advance(1500);
      matched = (await join(p)).body.matchId;
    }
    expect(matched).toBeTruthy();
    h.clock.advance(5000);
    let view = await state(p, matched);
    expect(view.players).toHaveLength(2);
    expect(JSON.stringify(view)).not.toMatch(/bot/i);
    while (view.state === 'active') {
      h.clock.advance(12_000);
      view = await state(p, matched);
    }
    expect(view.players.find((x: { isMe: boolean }) => !x.isMe).answered).toBe(10);
  });
});

describe('friend clash', () => {
  async function friends(a: Player, b: Player) {
    await a.api.post('/v1/friends/requests').send({ userId: b.id }).expect(200);
    await b.api.post('/v1/friends/requests').send({ userId: a.id }).expect(200, /friends/);
  }

  it('plays together when both are there, and pays one point per correct answer', async () => {
    const [a, b] = [await player(h, 'host'), await player(h, 'guest')];
    await a.api.post('/v1/clashes').send({ friendId: b.id, courseCode: COURSE }).expect(403);
    await friends(a, b);
    const match = (await a.api.post('/v1/clashes').send({ friendId: b.id, courseCode: COURSE }).expect(201)).body;
    const again = (await a.api.post('/v1/clashes').send({ friendId: b.id, courseCode: COURSE }).expect(201)).body;
    expect(again.id).toBe(match.id);
    const accepted = (await b.api.post(`/v1/clashes/${match.id}/accept`).expect(200)).body;
    expect(accepted).toMatchObject({ state: 'active', live: true });
    await playOut(match.id, [[a, 'a'], [b, 'b']]);
    expect((await state(a, match.id)).result).toMatchObject({ winnerUserId: a.id, pointsAwarded: 10, starsAwarded: 0 });
  });

  it('can be played one turn at a time', async () => {
    const [a, b] = [await player(h, 'early'), await player(h, 'later')];
    await friends(a, b);
    const match = (await a.api.post('/v1/clashes').send({ friendId: b.id, courseCode: COURSE }).expect(201)).body;
    h.clock.advance(10 * 60_000);
    const [a2, b2] = [await import('./helpers.js').then((m) => m.again(h, a)), await import('./helpers.js').then((m) => m.again(h, b))];
    const accepted = (await b2.api.post(`/v1/clashes/${match.id}/accept`).expect(200)).body;
    expect(accepted).toMatchObject({ state: 'active', live: false });
    await playOut(match.id, [[b2, 'b']]);
    expect((await state(b2, match.id)).state).toBe('active');
    await a2.api.post(`/v1/clashes/${match.id}/accept`).expect(200);
    await playOut(match.id, [[a2, 'a']]);
    expect((await state(a2, match.id)).result).toMatchObject({ winnerUserId: a.id });
    expect(await h.ctx.db.select().from(ledger).where(eq(ledger.userId, a.id))).toHaveLength(1);
  });
});
