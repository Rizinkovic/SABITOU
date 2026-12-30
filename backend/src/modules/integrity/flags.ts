import { uuidv7 } from 'uuidv7';
import type { Executor } from '../../db/client.js';
import { integrityFlags } from '../../db/schema.js';

export type FlagKind = (typeof integrityFlags.$inferInsert)['kind'];

/** Flags queue for an administrator. Nothing is punished automatically. */
export async function flag(db: Executor, now: Date, userId: string, kind: FlagKind, details: Record<string, unknown>) {
  await db.insert(integrityFlags).values({ id: uuidv7(), userId, kind, details, createdAt: now });
}
