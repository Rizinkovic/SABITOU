import { z } from 'zod';
import { publicUser, uuid } from '../../core/schemas.js';
import { LEAGUES, SIGNS } from '../../domain/rules.js';

const int = z.number().int();
/** `league` is null when it is above the requester's own. */
const userCard = z.strictObject({ ...publicUser.shape, league: z.enum(LEAGUES).nullable() }).meta({ id: 'UserCard' });

export const searchQuery = z.strictObject({ q: z.string().trim().min(2).max(20) });
export const userList = z.strictObject({ users: z.array(userCard) });

export const userProfile = z.strictObject({
  ...publicUser.shape,
  relationship: z.enum(['self', 'friends', 'request_sent', 'request_received', 'none']),
  /** Null for players in a higher league. */
  details: z.strictObject({
    bio: z.string(), sign: z.enum(SIGNS).nullable(), domainCode: z.string().nullable(), league: z.enum(LEAGUES),
    stars: int, points: int, highestLevel: int,
  }).nullable(),
});

const request = z.strictObject({ requestId: uuid, user: userCard });

export const friends = z.strictObject({
  friends: z.array(userCard), incoming: z.array(request), outgoing: z.array(request),
});

export const targetBody = z.strictObject({ userId: uuid });
export const userIdParams = z.strictObject({ id: uuid });
export const requestOutcome = z.strictObject({ status: z.enum(['pending', 'friends']) });

export const reportBody = z.strictObject({
  userId: uuid,
  reason: z.enum(['harassment', 'inappropriate_content', 'cheating', 'impersonation', 'other']),
  /** Only the text the reporter chooses to send is kept. */
  messageText: z.string().max(500).optional(),
});
