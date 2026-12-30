import { z } from 'zod';
import { isoTime, uuid } from '../../core/schemas.js';

export const friendParams = z.strictObject({ friendId: uuid });
/** The limit in force comes from configuration; this is only the outer bound. */
export const sendBody = z.strictObject({ clientId: uuid, text: z.string().trim().min(1).max(2000) });
export const message = z.strictObject({
  id: uuid, senderId: uuid, text: z.string(), createdAt: isoTime, expiresAt: isoTime,
}).meta({ id: 'ChatMessage' });
export const inbox = z.strictObject({ messages: z.array(message) });
export const ackBody = z.strictObject({ messageIds: z.array(uuid).min(1).max(200) });
