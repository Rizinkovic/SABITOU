import { eq } from 'drizzle-orm';
import type { GameConfig } from '../../core/config.js';
import { fail } from '../../core/errors.js';
import type { Tx } from '../../db/client.js';
import { matchAnswers, matches } from '../../db/schema.js';
import { textsFor } from '../questions/delivery.js';
import * as repo from './repository.js';
import { settle, type Standing } from './settlement.js';
import { currentPosition, type Responder, timeline, type Turn } from './timeline.js';

export interface MatchSnapshot {
  match: repo.Match;
  seats: repo.Seat[];
  answers: repo.MatchAnswer[];
  /** Schedule of each player who has started. In a live match both share one. */
  turns: Map<string, Turn[]>;
}

const responderFor = (seat: repo.Seat, answers: repo.MatchAnswer[]): Responder => (position, openAt) => {
  const given = answers.find((a) => a.userId === seat.player.userId && a.position === position);
  if (given) return given.answeredAt.getTime();
  const planned = seat.player.plan?.[position];
  return planned ? openAt + planned.delayMs : undefined;
};

function schedules(config: GameConfig, match: repo.Match, seats: repo.Seat[], answers: repo.MatchAnswer[], now: Date) {
  const limits = match.issued.map((i) => i.timeLimitSec * 1000);
  const turns = new Map<string, Turn[]>();
  for (const seat of seats) {
    const { startAt, userId } = seat.player;
    if (!startAt) continue;
    const participants = match.live ? seats : [seat];
    turns.set(userId, timeline(
      startAt.getTime(), limits, config.timing.matchGapMs,
      participants.map((p) => responderFor(p, answers)), now.getTime(),
    ));
  }
  return turns;
}

/** Writes down the answers a computer opponent has given by now. */
async function recordPlannedAnswers(tx: Tx, snapshot: MatchSnapshot, now: Date): Promise<void> {
  const { match, seats, answers, turns } = snapshot;
  for (const seat of seats) {
    const { userId, plan } = seat.player;
    if (!plan) continue;
    const schedule = turns.get(userId) ?? [];
    for (const [position, turn] of schedule.entries()) {
      const planned = plan[position]!;
      const answeredAt = turn.openAt + planned.delayMs;
      if (answeredAt > now.getTime() || answers.some((a) => a.userId === userId && a.position === position)) continue;
      const questionId = match.issued[position]!.questionId;
      const text = (await textsFor(tx, [questionId], 'en')).get(questionId)!;
      const row = {
        matchId: match.id, userId, position, choiceId: planned.choiceId,
        correct: planned.choiceId === text.correctId, elapsedMs: planned.delayMs, answeredAt: new Date(answeredAt),
      };
      await tx.insert(matchAnswers).values(row).onConflictDoNothing();
      answers.push(row);
    }
  }
}

function standingOf(snapshot: MatchSnapshot, seat: repo.Seat, forfeited: boolean): Standing {
  const { match, answers } = snapshot;
  const mine = answers.filter((a) => a.userId === seat.player.userId);
  return {
    userId: seat.player.userId,
    isBot: seat.isBot,
    forfeited,
    score: mine.filter((a) => a.correct).length,
    // An unanswered question costs its whole time.
    totalMs: match.issued.reduce(
      (sum, q, position) => sum + (mine.find((a) => a.position === position)?.elapsedMs ?? q.timeLimitSec * 1000), 0),
  };
}

const isDisconnected = (config: GameConfig, seat: repo.Seat, now: Date) => {
  const { lastSeenAt, startAt, plan } = seat.player;
  if (plan || !startAt) return false;
  const seen = Math.max(lastSeenAt?.getTime() ?? 0, startAt.getTime());
  return now.getTime() - seen > config.timing.disconnectMs;
};

/**
 * Brings a match up to date: computer answers, disconnects, expiry and the final result.
 * There are no timers on the server, so every request that touches a match calls this first.
 */
export async function advance(tx: Tx, config: GameConfig, now: Date, matchId: string): Promise<MatchSnapshot> {
  const match = await repo.lockMatch(tx, matchId);
  if (!match) fail('NOT_FOUND');
  const [seats, answers] = [await repo.playersOf(tx, matchId), await repo.answersOf(tx, matchId)];
  const snapshot: MatchSnapshot = { match, seats, answers, turns: schedules(config, match, seats, answers, now) };
  const expired = match.expiresAt <= now;

  if (match.state === 'pending' && expired) {
    await tx.update(matches).set({ state: 'expired' }).where(eq(matches.id, matchId));
    match.state = 'expired';
  }
  if (match.state !== 'active') return snapshot;

  await recordPlannedAnswers(tx, snapshot, now);
  snapshot.turns = schedules(config, match, seats, answers, now);

  const finished = (seat: repo.Seat) => {
    const turns = snapshot.turns.get(seat.player.userId);
    return turns !== undefined && currentPosition(turns, now.getTime()) === null;
  };
  // Leaving only forfeits a live match; an asynchronous turn simply runs out of time.
  const gone = seats.map((seat) => match.live && !finished(seat) && isDisconnected(config, seat, now));
  if (gone.includes(true) || seats.every(finished) || expired || seats.length < 2) {
    if (seats.length < 2) {
      await tx.update(matches).set({ state: 'expired' }).where(eq(matches.id, matchId));
      match.state = 'expired';
      return snapshot;
    }
    const standings = seats.map((seat, i) =>
      standingOf(snapshot, seat, gone[i]! || (expired && !seat.player.startAt))) as [Standing, Standing];
    await settle(tx, config, now, match, standings);
    return { ...(await reload(tx, matchId)), turns: snapshot.turns };
  }
  return snapshot;
}

async function reload(tx: Tx, matchId: string) {
  return {
    match: (await repo.lockMatch(tx, matchId))!,
    seats: await repo.playersOf(tx, matchId),
    answers: await repo.answersOf(tx, matchId),
  };
}
