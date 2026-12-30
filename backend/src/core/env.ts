import { z } from 'zod';

const base64Key = z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64 encoded');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  FIELD_ENCRYPTION_KEY: base64Key,
  PACK_SIGNING_KEY: z.string().min(32),
  JOB_SECRET: z.string().min(32),
  APP_LINK_URL: z.url(),
  ADMIN_ORIGIN: z.url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  FCM_SERVICE_ACCOUNT: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Empty strings come from unfilled .env templates and mean "not set".
  const filled = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(filled);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment. ${names.join('; ')}`);
  }
  return parsed.data;
}
