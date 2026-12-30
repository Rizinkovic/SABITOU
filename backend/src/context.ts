import type { Ctx } from './core/context.js';
import { loadEnv } from './core/env.js';
import { createLogger } from './core/logger.js';
import { createDb } from './db/client.js';
import { googleVerifier } from './modules/auth/google.js';
import { resendMailer } from './modules/auth/mailer.js';
import { fcmSender } from './modules/notifications/fcm.js';
import { groqClient } from './modules/questions/groq.js';

/** The production wiring of every outside dependency. */
export function createContext() {
  const env = loadEnv();
  const { db, pool } = createDb(env.DATABASE_URL);
  const ctx: Ctx = {
    db,
    env,
    log: createLogger('info'),
    now: () => new Date(),
    random: Math.random,
    google: googleVerifier(env.GOOGLE_CLIENT_ID),
    mailer: resendMailer(env.EMAIL_API_KEY, env.EMAIL_FROM),
    push: fcmSender(env.FCM_SERVICE_ACCOUNT),
    ai: groqClient(env.GROQ_API_KEY),
  };
  return { ctx, pool };
}
