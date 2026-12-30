import { jwtVerify, SignJWT } from 'jose';
import type { Ctx } from '../../core/context.js';
import { fail } from '../../core/errors.js';

export const ACCESS_TTL_SEC = 15 * 60;
const ISSUER = 'sabitou';

const key = (ctx: Ctx) => new TextEncoder().encode(ctx.env.JWT_SECRET);

export function signAccessToken(ctx: Ctx, userId: string, sessionId: string): Promise<string> {
  const issued = Math.floor(ctx.now().getTime() / 1000);
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setSubject(userId)
    .setIssuedAt(issued)
    .setExpirationTime(issued + ACCESS_TTL_SEC)
    .sign(key(ctx));
}

export async function verifyAccessToken(ctx: Ctx, token: string): Promise<{ userId: string; sessionId: string }> {
  try {
    const { payload } = await jwtVerify(token, key(ctx), {
      issuer: ISSUER, algorithms: ['HS256'], currentDate: ctx.now(),
    });
    return { userId: payload.sub!, sessionId: payload.sid as string };
  } catch {
    return fail('TOKEN_INVALID');
  }
}
