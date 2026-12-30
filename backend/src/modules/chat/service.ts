import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { decrypt, encrypt } from '../../core/crypto.js';
import { fail } from '../../core/errors.js';
import { HOUR_MS } from '../../core/time.js';
import { chatMessages } from '../../db/schema.js';
import { enqueue } from '../notifications/outbox.js';
import { deliverDue } from '../notifications/service.js';
import { areFriends } from '../social/repository.js';

type Message = typeof chatMessages.$inferSelect;

/** Encrypted at rest with a server key. This is not end-to-end encryption. */
const context = (id: string) => `chat:${id}`;

const present = (ctx: Ctx, m: Message) => ({
  id: m.id,
  senderId: m.senderId,
  text: decrypt(m.bodyEncrypted, ctx.env.FIELD_ENCRYPTION_KEY, context(m.id)),
  createdAt: m.createdAt.toISOString(),
  expiresAt: m.expiresAt.toISOString(),
});

export const purgeExpired = (ctx: Ctx) => ctx.db.delete(chatMessages).where(lte(chatMessages.expiresAt, ctx.now()));

export async function inbox(ctx: Ctx, userId: string) {
  // Purged on read as well, in case the cleanup job is late.
  await purgeExpired(ctx);
  const rows = await ctx.db.select().from(chatMessages)
    .where(eq(chatMessages.recipientId, userId)).orderBy(asc(chatMessages.createdAt), asc(chatMessages.id)).limit(200);
  return { messages: rows.map((m) => present(ctx, m)) };
}

export async function send(ctx: Ctx, userId: string, friendId: string, input: { clientId: string; text: string }) {
  const config = await loadConfig(ctx.db);
  if ([...input.text].length > config.chat.maxLength) fail('VALIDATION_FAILED');
  if (!(await areFriends(ctx.db, userId, friendId))) fail('FORBIDDEN');
  const now = ctx.now();
  const id = uuidv7();
  const inserted = await ctx.db.transaction(async (tx) => {
    const [row] = await tx.insert(chatMessages).values({
      id, senderId: userId, recipientId: friendId, clientId: input.clientId,
      bodyEncrypted: encrypt(input.text, ctx.env.FIELD_ENCRYPTION_KEY, context(id)),
      expiresAt: new Date(now.getTime() + config.chat.ttlHours * HOUR_MS), createdAt: now,
    }).onConflictDoNothing().returning();
    if (row) {
      await enqueue(tx, now, { userId: friendId, type: 'chat_message', data: { senderId: userId }, dedupeKey: `chat:${id}` });
    }
    return row;
  });
  if (inserted) {
    await deliverDue(ctx, friendId);
    return present(ctx, inserted);
  }
  // A retry of a message that already arrived.
  const [existing] = await ctx.db.select().from(chatMessages)
    .where(and(eq(chatMessages.senderId, userId), eq(chatMessages.clientId, input.clientId)));
  return present(ctx, existing!);
}

/** Delivered messages are deleted from the server. */
export async function acknowledge(ctx: Ctx, userId: string, messageIds: string[]): Promise<void> {
  await ctx.db.delete(chatMessages)
    .where(and(eq(chatMessages.recipientId, userId), inArray(chatMessages.id, messageIds)));
}
