import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { authenticate } from './core/authenticate.js';
import type { Ctx } from './core/context.js';
import { AppError, type ErrorCode, fail } from './core/errors.js';
import type { AnyRoute } from './core/http.js';
import { consume } from './core/rate-limit.js';
import { ROUTES } from './routes.js';

const GLOBAL_PER_IP_PER_MINUTE = 600;

const expressPath = (path: string) => path.replace(/\{(\w+)\}/g, ':$1');

function handle(ctx: Ctx, definition: AnyRoute): RequestHandler {
  return async (req, res) => {
    const ip = req.ip ?? 'unknown';
    const { limit } = definition;
    if (limit) await consume(ctx.db, `${limit.name}:ip:${ip}`, limit.max * 4, limit.windowSec, ctx.now());
    const principal = await authenticate(ctx, req, definition.auth);
    if (limit) {
      // Account and device are limited more tightly than an address that many users may share.
      const device = req.get('x-device-id')?.slice(0, 64);
      if (principal) await consume(ctx.db, `${limit.name}:user:${principal.userId}`, limit.max, limit.windowSec, ctx.now());
      if (device) await consume(ctx.db, `${limit.name}:device:${device}`, limit.max, limit.windowSec, ctx.now());
    }
    const result = await definition.handler(ctx, {
      params: definition.params?.parse(req.params),
      query: definition.query?.parse(req.query),
      body: definition.body?.parse(req.body ?? {}),
      userId: principal?.userId,
      sessionId: principal?.sessionId,
    });
    if (!definition.response) {
      res.status(204).end();
      return;
    }
    // Parsing the output guarantees that no undeclared field ever leaves the server.
    const output = definition.response.safeParse(result);
    // A response that breaks its own schema is a server fault, not a bad request.
    if (!output.success) throw new Error(`Invalid response: ${z.prettifyError(output.error)}`);
    res.status(definition.status ?? 200).json(output.data);
  };
}

const isBadRequestBody = (error: unknown) =>
  typeof error === 'object' && error !== null && 'type' in error && String(error.type).startsWith('entity.');

export function createApp(ctx: Ctx): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: [ctx.env.ADMIN_ORIGIN, new URL(ctx.env.APP_LINK_URL).origin].filter((o) => o !== undefined) }));

  app.use((req, res, next) => {
    const started = Date.now();
    res.locals.requestId = randomUUID();
    res.set('x-request-id', res.locals.requestId);
    res.on('finish', () => ctx.log.info({
      requestId: res.locals.requestId, method: req.method, route: req.route?.path,
      status: res.statusCode, ms: Date.now() - started,
    }, 'request'));
    next();
  });

  app.use(async (req, _res, next) => {
    await consume(ctx.db, `all:ip:${req.ip}`, GLOBAL_PER_IP_PER_MINUTE, 60, ctx.now());
    next();
  });
  app.use('/v1/sync', express.json({ limit: '256kb' }));
  app.use(express.json({ limit: '32kb' }));

  for (const definition of ROUTES) app[definition.method](expressPath(definition.path), handle(ctx, definition));

  app.use(() => fail('NOT_FOUND'));

  const onError: ErrorRequestHandler = (error, req, res, _next) => {
    let code: ErrorCode = 'INTERNAL';
    let status = 500;
    // Drizzle wraps driver errors; its own message holds query parameters, so it is never logged.
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    if (error instanceof AppError) ({ code, status } = error);
    else if (error instanceof z.ZodError) [code, status] = ['VALIDATION_FAILED', 400];
    else if (isBadRequestBody(error)) [code, status] = ['VALIDATION_FAILED', 400];
    else if (cause?.code === '23505') [code, status] = ['CONFLICT', 409];
    if (code === 'INTERNAL') {
      ctx.log.error({
        requestId: res.locals.requestId, route: req.route?.path, dbCode: cause?.code,
        error: cause?.message ?? (error as Error).message, stack: cause ? undefined : (error as Error).stack,
      }, 'request failed');
    }
    res.status(status).json({ error: { code, requestId: res.locals.requestId } });
  };
  app.use(onError);
  return app;
}
