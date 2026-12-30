import { z } from 'zod';
import { hmac, safeEqual } from '../../core/crypto.js';
import { fail } from '../../core/errors.js';

const payload = z.object({
  userId: z.string(),
  epoch: z.number(),
  courseCode: z.string(),
  level: z.number(),
  language: z.enum(['en', 'fr']),
  questions: z.array(z.tuple([z.string(), z.number()])),
  issuedAt: z.number(),
  expiresAt: z.number(),
});

export type PackClaims = z.infer<typeof payload>;

/** The token carries what was issued, signed, so the server need not store unplayed packs. */
export function signPack(claims: PackClaims, key: string): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${hmac(body, key)}`;
}

export function readPack(token: string, key: string): PackClaims {
  const [body, signature] = token.split('.');
  if (!body || !signature || !safeEqual(signature, hmac(body, key))) fail('PACK_INVALID');
  return payload.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
}
