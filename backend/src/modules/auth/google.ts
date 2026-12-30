import { createRemoteJWKSet, jwtVerify } from 'jose';
import { fail } from '../../core/errors.js';

export interface GoogleIdentity {
  subject: string;
  email: string;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

export function googleVerifier(clientId: string | undefined): GoogleVerifier {
  const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  return async (idToken) => {
    if (!clientId) fail('SERVICE_UNAVAILABLE');
    const verified = await jwtVerify(idToken, keys, {
      audience: clientId, issuer: ['https://accounts.google.com', 'accounts.google.com'],
    }).catch(() => fail('TOKEN_INVALID'));
    const { sub, email, email_verified: emailVerified } = verified.payload;
    if (!sub || typeof email !== 'string' || emailVerified !== true) fail('TOKEN_INVALID');
    return { subject: sub, email };
  };
}
