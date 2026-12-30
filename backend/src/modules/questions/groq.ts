import { fail } from '../../core/errors.js';

export interface AiRequest {
  model: string;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
}

export interface AiReply {
  content: unknown;
  tokens: number;
  /** Set when the provider's headers show the allowance is nearly used up. */
  pauseSec?: number;
}

export type AiClient = (request: AiRequest) => Promise<AiReply>;

export class AiRateLimited extends Error {
  constructor(readonly retryAfterSec: number) {
    super('AI provider rate limit');
  }
}

const LOW_TOKENS = 2000;

/** Groq writes durations such as "7.66s", "2m59.5s" or "1h2m". */
export function durationSeconds(value: string | null): number {
  const units = { h: 3600, m: 60, s: 1, ms: 0.001 } as const;
  let total = 0;
  for (const [, amount, unit] of (value ?? '').matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    total += Number(amount) * units[unit as keyof typeof units];
  }
  return Math.ceil(total);
}

function pauseFrom(headers: Headers): number {
  const requests = headers.get('x-ratelimit-remaining-requests');
  const tokens = headers.get('x-ratelimit-remaining-tokens');
  return Math.max(
    requests !== null && Number(requests) <= 0 ? durationSeconds(headers.get('x-ratelimit-reset-requests')) : 0,
    tokens !== null && Number(tokens) < LOW_TOKENS ? durationSeconds(headers.get('x-ratelimit-reset-tokens')) : 0,
  );
}

export function groqClient(apiKey: string | undefined): AiClient {
  return async ({ model, system, user, schemaName, schema }) => {
    if (!apiKey) fail('SERVICE_UNAVAILABLE');
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (response.status === 429) throw new AiRateLimited(Number(response.headers.get('retry-after') ?? 60));
    if (!response.ok) throw new Error(`Groq request failed with ${response.status}`);
    const body = (await response.json()) as {
      choices: { message: { content: string } }[];
      usage?: { total_tokens: number };
    };
    return {
      content: JSON.parse(body.choices[0]!.message.content),
      tokens: body.usage?.total_tokens ?? 0,
      pauseSec: pauseFrom(response.headers) || undefined,
    };
  };
}
