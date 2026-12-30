import { importPKCS8, SignJWT } from 'jose';

export type PushOutcome = 'sent' | 'invalid_token' | 'failed';
export type PushSender = (deviceToken: string, data: Record<string, string>) => Promise<PushOutcome>;

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** Firebase Cloud Messaging HTTP v1, with data-only messages. */
export function fcmSender(serviceAccountJson: string | undefined): PushSender {
  if (!serviceAccountJson) return async () => 'failed';
  const account = JSON.parse(serviceAccountJson) as ServiceAccount;
  let cached: { token: string; expiresAt: number } | undefined;

  async function accessToken(): Promise<string> {
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(account.client_email)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(await importPKCS8(account.private_key, 'RS256'));
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`FCM authorisation failed with ${response.status}`);
    const body = (await response.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return cached.token;
  }

  return async (deviceToken, data) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: { token: deviceToken, data, android: { priority: 'high' } } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return 'sent';
    return response.status === 404 ? 'invalid_token' : 'failed';
  };
}
