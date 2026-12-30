import type { Logger } from 'pino';
import type { Db } from '../db/client.js';
import type { AiClient } from '../modules/questions/groq.js';
import type { PushSender } from '../modules/notifications/fcm.js';
import type { Mailer } from '../modules/auth/mailer.js';
import type { GoogleVerifier } from '../modules/auth/google.js';
import type { Env } from './env.js';
import type { Random } from './random.js';

/** Everything a service may depend on. Tests replace the clock, randomness and outside services. */
export interface Ctx {
  db: Db;
  env: Env;
  log: Logger;
  now: () => Date;
  random: Random;
  google: GoogleVerifier;
  mailer: Mailer;
  push: PushSender;
  ai: AiClient;
}
