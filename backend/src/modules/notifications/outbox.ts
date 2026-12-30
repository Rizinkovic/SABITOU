import { uuidv7 } from 'uuidv7';
import type { Executor } from '../../db/client.js';
import { notifications } from '../../db/schema.js';

export type NotificationType = (typeof notifications.$inferInsert)['type'];

export interface Notice {
  userId: string;
  type: NotificationType;
  /** Codes and ids only: the app writes the text in the user's language. */
  data: Record<string, string>;
  dedupeKey: string;
}

export async function enqueue(db: Executor, now: Date, notice: Notice): Promise<void> {
  await db.insert(notifications).values({ id: uuidv7(), ...notice, dueAt: now, createdAt: now }).onConflictDoNothing();
}
