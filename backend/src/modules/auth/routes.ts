import { z } from 'zod';
import { route } from '../../core/http.js';
import * as s from './schema.js';
import * as service from './service.js';

const limit = { name: 'auth', max: 20, windowSec: 600 };

export const authRoutes = [
  route({
    method: 'post', path: '/v1/auth/google', tag: 'Auth', summary: 'Sign in with a Google ID token', auth: 'none', limit,
    body: s.googleBody, response: s.session, errors: ['TOKEN_INVALID'],
    handler: (ctx, { body }) => service.signInWithGoogle(ctx, body),
  }),
  route({
    method: 'post', path: '/v1/auth/email/request', tag: 'Auth', summary: 'Email a one-time sign-in link', auth: 'none', limit,
    body: s.emailRequestBody, status: 202, response: z.strictObject({ accepted: z.literal(true) }),
    handler: (ctx, { body }) => service.requestEmailLink(ctx, body),
  }),
  route({
    method: 'post', path: '/v1/auth/email/verify', tag: 'Auth', summary: 'Exchange an email link token for a session', auth: 'none', limit,
    body: s.emailVerifyBody, response: s.session, errors: ['TOKEN_INVALID'],
    handler: (ctx, { body }) => service.verifyEmailLink(ctx, body),
  }),
  route({
    method: 'post', path: '/v1/auth/refresh', tag: 'Auth', summary: 'Rotate the refresh token', auth: 'none',
    limit: { name: 'refresh', max: 60, windowSec: 600 }, body: s.refreshBody, response: s.session, errors: ['TOKEN_INVALID'],
    handler: (ctx, { body }) => service.refresh(ctx, body.refreshToken),
  }),
  route({
    method: 'post', path: '/v1/auth/logout', tag: 'Auth', summary: 'End this session', auth: 'none', limit, body: s.refreshBody,
    handler: (ctx, { body }) => service.logout(ctx, body.refreshToken),
  }),
];
