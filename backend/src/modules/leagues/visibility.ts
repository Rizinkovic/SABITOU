import { eq } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';
import { userTotals } from '../../db/schema.js';

/** Nobody sees the totals or rank of a league above their own. */
export const canSeeLeagueData = (viewerLeague: number, targetLeague: number): boolean => targetLeague <= viewerLeague;

export async function totalsOf(db: Executor, userId: string) {
  const [totals] = await db.select().from(userTotals).where(eq(userTotals.userId, userId));
  return totals!;
}
