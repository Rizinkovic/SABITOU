import { pino, type Logger } from 'pino';

/** Request bodies are never logged. Redaction is a second line of defence for personal data. */
export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: ['*.email', '*.phone', '*.token', '*.refreshToken', '*.idToken', 'req.headers.authorization'],
  });
}
