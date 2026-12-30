import { sql } from 'drizzle-orm';
import type { Executor } from '../db/client.js';
import { rateLimits } from '../db/schema.js';
import { fail } from './errors.js';

/** Fixed-window counter in PostgreSQL, because serverless instances share no memory. */
export async function consume(db: Executor, key: string, max: number, windowSec: number, now: Date): Promise<void> {
  const windowStart = new Date(Math.floor(now.getTime() / (windowSec * 1000)) * windowSec * 1000);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (row!.count > max) fail('RATE_LIMITED');
}
