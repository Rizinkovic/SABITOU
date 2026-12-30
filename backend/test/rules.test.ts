import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as config } from '../src/core/config.js';
import { ageOn, weekStartOf } from '../src/core/time.js';
import {
  astrologicalSign, bandOf, competitionStars, isPassed, leagueFor, pointsPerAnswer, questionsPerLevel,
} from '../src/domain/rules.js';
import { winnerOf } from '../src/modules/matches/settlement.js';
import { currentPosition, timeline } from '../src/modules/matches/timeline.js';
import { quietUntil } from '../src/modules/notifications/service.js';
import { evaluate } from '../src/modules/questions/arithmetic.js';
import { durationSeconds } from '../src/modules/questions/groq.js';
import { type Candidate, rejectionReason, timeLimitFor } from '../src/modules/questions/validator.js';
import { elapsedSince } from '../src/modules/quiz/service.js';

describe('scoring rules', () => {
  it('pays by level tier, including the boundaries', () => {
    expect([1, 10, 11, 100, 101, 200, 201].map((l) => pointsPerAnswer(config, l))).toEqual([1, 1, 2, 2, 5, 5, 10]);
  });
  it('asks 5 questions below level 10 and 10 from there', () => {
    expect([questionsPerLevel(config, 9), questionsPerLevel(config, 10)]).toEqual([5, 10]);
  });
  it('passes at 80 percent', () => {
    expect([isPassed(config, 4, 5), isPassed(config, 3, 5), isPassed(config, 8, 10), isPassed(config, 7, 10), isPassed(config, 0, 0)])
      .toEqual([true, false, true, false, false]);
  });
  it('promotes exactly at the threshold', () => {
    expect([0, 1999, 2000, 4999, 5000, 8000, 9999, 10_000].map((s) => leagueFor(config, s))).toEqual([0, 0, 1, 1, 2, 3, 3, 4]);
  });
  it('gives 2 stars per answer and 10 more for a perfect round', () => {
    expect([competitionStars(config, 0), competitionStars(config, 9), competitionStars(config, 10)]).toEqual([0, 18, 30]);
  });
  it('bands levels', () => {
    expect([10, 11, 30, 31, 60, 61, 100, 101, 200, 201].map(bandOf)).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  });
  it('derives the sign and the age', () => {
    expect([astrologicalSign('2000-03-20'), astrologicalSign('2000-03-21'), astrologicalSign('2000-12-22')])
      .toEqual(['PISCES', 'ARIES', 'CAPRICORN']);
    const today = new Date('2027-01-06T12:00:00Z');
    expect([ageOn('2014-01-06', today), ageOn('2014-01-07', today)]).toEqual([13, 12]);
  });
  it('starts the game week on Monday in Douala', () => {
    expect(weekStartOf(new Date('2027-01-10T22:59:00Z'))).toBe('2027-01-04');
    expect(weekStartOf(new Date('2027-01-10T23:00:00Z'))).toBe('2027-01-11');
  });
  it('holds notifications during quiet hours', () => {
    expect(quietUntil(config, new Date('2027-01-06T11:00:00Z'))).toBeUndefined();
    expect(quietUntil(config, new Date('2027-01-06T21:00:00Z'))?.toISOString()).toBe('2027-01-07T06:00:00.000Z');
  });
});

describe('timing', () => {
  const at = (ms: number) => new Date(ms);
  it('starts the clock when shown, within bounds', () => {
    expect(elapsedSince(config, at(0), true, at(1000), at(4000))).toBe(3000);
    // Claiming a late start cannot exceed the pause allowed after a right answer.
    expect(elapsedSince(config, at(0), true, at(20_000), at(20_000))).toBe(15_000);
    // A longer pause is allowed while an explanation is being read.
    expect(elapsedSince(config, at(0), false, at(20_000), at(21_000))).toBe(1000);
    expect(elapsedSince(config, at(5000), true, at(0), at(8000))).toBe(3000);
  });
  it('closes a match question when everyone has answered', () => {
    const answered = (ms: number) => (position: number, openAt: number) => (position === 0 ? openAt + ms : undefined);
    const turns = timeline(1000, [10_000, 10_000], 2000, [answered(3000), answered(4000)], 8000);
    expect(turns).toEqual([{ openAt: 1000, closeAt: 5000 }, { openAt: 7000, closeAt: 17_000 }]);
    expect(currentPosition(turns, 6000)).toBe(1);
    expect(currentPosition(turns, 17_000)).toBeNull();
  });
  it('decides a match by score, then time, and a forfeit always loses', () => {
    const p = (userId: string, score: number, totalMs: number, forfeited = false) =>
      ({ userId, score, totalMs, forfeited, isBot: false });
    expect(winnerOf([p('a', 5, 9), p('b', 4, 1)])).toBe('a');
    expect(winnerOf([p('a', 5, 9), p('b', 5, 1)])).toBe('b');
    expect(winnerOf([p('a', 5, 9), p('b', 5, 9)])).toBeNull();
    expect(winnerOf([p('a', 9, 1, true), p('b', 0, 9)])).toBe('b');
  });
});

describe('question checks', () => {
  const side = { text: 'What is 2 x 3?', options: (['a', 'b', 'c', 'd'] as const).map((id, i) => ({ id, text: String(i + 6) })), explanation: 'x' };
  const good = { en: side, fr: side, correctId: 'a', difficulty: 1, timeLimitSec: 10, calculation: '2*3' } as Candidate;

  it('recomputes arithmetic without eval', () => {
    expect([evaluate('2+3*4'), evaluate('(2+3)*4'), evaluate('-2^2'), evaluate('2^3^2'), evaluate('10/4')])
      .toEqual([14, 20, -4, 512, 2.5]);
    expect([evaluate('process.exit()'), evaluate('1/0'), evaluate('(1')]).toEqual([null, null, null]);
  });
  it('rejects a wrong calculation and repeated options', () => {
    expect(rejectionReason(good)).toBeNull();
    expect(rejectionReason({ ...good, calculation: '2*4' })).toBe('wrong_calculation');
    const repeated = { ...side, options: side.options.map((o) => ({ ...o, text: 'same' })) };
    expect(rejectionReason({ ...good, fr: repeated })).toBe('duplicate_option');
  });
  it('keeps time limits inside the band', () => {
    expect([timeLimitFor(1, 20), timeLimitFor(2, 15), timeLimitFor(6, 10)]).toEqual([10, 15, 20]);
  });
  it('reads provider reset times', () => {
    expect([durationSeconds('7.66s'), durationSeconds('2m59.5s'), durationSeconds('120ms'), durationSeconds(null)])
      .toEqual([8, 180, 1, 0]);
  });
});
