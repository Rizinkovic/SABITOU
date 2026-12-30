/**
 * The server-fixed schedule of a match. A question closes when everyone taking it has answered,
 * or when its time runs out; the next one opens after a short gap. Nothing is stored: the
 * schedule follows from the start time and the answer times.
 */
export interface Turn {
  openAt: number;
  closeAt: number;
}

/** When a participant answers a question that opened at `openAt`, or undefined if not (yet) known. */
export type Responder = (position: number, openAt: number) => number | undefined;

export function timeline(
  startAt: number, limitsMs: number[], gapMs: number, responders: Responder[], now: number,
): Turn[] {
  const turns: Turn[] = [];
  let openAt = startAt;
  for (const [position, limit] of limitsMs.entries()) {
    const deadline = openAt + limit;
    const times = responders.map((respond) => respond(position, openAt));
    const everyone = times.every((t) => t !== undefined && t <= now);
    const closeAt = everyone ? Math.min(deadline, Math.max(...(times as number[]))) : deadline;
    turns.push({ openAt, closeAt });
    openAt = closeAt + gapMs;
  }
  return turns;
}

/** The question in play or about to open, or null once all have closed. */
export function currentPosition(turns: Turn[], now: number): number | null {
  const index = turns.findIndex((turn) => now < turn.closeAt);
  return index === -1 ? null : index;
}
