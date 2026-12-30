import type { z } from 'zod';
import type { Ctx } from './context.js';
import type { ErrorCode } from './errors.js';

/**
 * `user` accepts an account that is still onboarding, `player` needs a finished profile,
 * `optional` reads a token when one is sent, `job` needs the job secret.
 */
export type Auth = 'none' | 'optional' | 'user' | 'player' | 'job';

export type Method = 'get' | 'post' | 'patch' | 'delete';

export interface RateLimit {
  name: string;
  max: number;
  windowSec: number;
}

type Parsed<S> = S extends z.ZodType ? z.output<S> : undefined;

export interface Input<A extends Auth, P, Q, B> {
  params: Parsed<P>;
  query: Parsed<Q>;
  body: Parsed<B>;
  userId: A extends 'user' | 'player' ? string : string | undefined;
  sessionId: A extends 'user' | 'player' ? string : string | undefined;
}

export interface RouteDef<
  A extends Auth = Auth,
  P extends z.ZodType | undefined = z.ZodType | undefined,
  Q extends z.ZodType | undefined = z.ZodType | undefined,
  B extends z.ZodType | undefined = z.ZodType | undefined,
  R extends z.ZodType | undefined = z.ZodType | undefined,
> {
  method: Method;
  /** OpenAPI style, e.g. /v1/matches/{id}. The same definition builds Express and openapi.yaml. */
  path: string;
  tag: string;
  summary: string;
  auth: A;
  params?: P;
  query?: Q;
  body?: B;
  /** Omit for 204 responses. */
  response?: R;
  status?: 200 | 201 | 202 | 204;
  limit?: RateLimit;
  errors?: ErrorCode[];
  handler: (ctx: Ctx, input: Input<A, P, Q, B>) => Promise<R extends z.ZodType ? z.input<R> : void>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRoute = RouteDef<any, any, any, any, any>;

export function route<
  A extends Auth,
  P extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  B extends z.ZodType | undefined = undefined,
  R extends z.ZodType | undefined = undefined,
>(definition: RouteDef<A, P, Q, B, R>): AnyRoute {
  return definition as unknown as AnyRoute;
}
