import { z } from 'zod';
import { route } from '../../core/http.js';
import { idParams } from '../../core/schemas.js';
import * as s from './schema.js';
import * as service from './service.js';

const tag = 'Me';
const profileLimit = { name: 'profile', max: 30, windowSec: 600 };

export const userRoutes = [
  route({
    method: 'get', path: '/v1/me', tag, summary: 'Own profile', auth: 'user', response: s.profile,
    handler: (ctx, { userId }) => service.getProfile(ctx, userId),
  }),
  route({
    method: 'patch', path: '/v1/me', tag, summary: 'Update profile fields and consents', auth: 'user', limit: profileLimit,
    body: s.updateProfileBody, response: s.profile, errors: ['AGE_RESTRICTED', 'BIRTH_DATE_LOCKED'],
    handler: (ctx, { userId, body }) => service.updateProfile(ctx, userId, body),
  }),
  route({
    method: 'delete', path: '/v1/me', tag, summary: 'Delete the account', auth: 'user',
    handler: (ctx, { userId }) => service.deleteAccount(ctx, userId),
  }),
  route({
    method: 'get', path: '/v1/me/username-available', tag, summary: 'Live username check', auth: 'user',
    limit: { name: 'username-check', max: 60, windowSec: 60 }, query: s.usernameQuery, response: s.availability,
    handler: (ctx, { userId, query }) => service.isUsernameAvailable(ctx, userId, query.username),
  }),
  route({
    method: 'patch', path: '/v1/me/username', tag, summary: 'Set or change the username', auth: 'user', limit: profileLimit,
    body: s.usernameBody, response: s.profile, errors: ['USERNAME_TAKEN', 'USERNAME_CHANGE_TOO_SOON'],
    handler: (ctx, { userId, body }) => service.changeUsername(ctx, userId, body.username),
  }),
  route({
    method: 'patch', path: '/v1/me/domain', tag, summary: 'Set the domain; changing it erases progress', auth: 'user',
    limit: profileLimit, body: s.domainBody, response: s.profile, errors: ['REAUTH_REQUIRED'],
    handler: (ctx, { userId, body }) => service.changeDomain(ctx, userId, body),
  }),
  route({
    method: 'patch', path: '/v1/me/courses', tag, summary: 'Replace the additional courses', auth: 'user',
    limit: profileLimit, body: s.coursesBody, response: s.profile, errors: ['COURSE_NOT_AVAILABLE'],
    handler: (ctx, { userId, body }) => service.changeCourses(ctx, userId, body.courseCodes),
  }),
  route({
    method: 'post', path: '/v1/me/email', tag, summary: 'Send a confirmation link to a new email', auth: 'user',
    limit: { name: 'email-change', max: 3, windowSec: 3600 }, body: s.emailBody, status: 202,
    response: z.strictObject({ accepted: z.literal(true) }), errors: ['EMAIL_TAKEN'],
    handler: (ctx, { userId, body }) => service.requestEmailChange(ctx, userId, body.email),
  }),
  route({
    method: 'post', path: '/v1/me/email/confirm', tag, summary: 'Confirm the new email', auth: 'user', limit: profileLimit,
    body: s.emailConfirmBody, response: s.profile, errors: ['TOKEN_INVALID', 'EMAIL_TAKEN'],
    handler: (ctx, { userId, body }) => service.confirmEmailChange(ctx, userId, body.token),
  }),
  route({
    method: 'get', path: '/v1/me/stats', tag, summary: 'Usage statistics', auth: 'user', response: s.stats,
    handler: (ctx, { userId }) => service.getStats(ctx, userId),
  }),
  route({
    method: 'get', path: '/v1/me/sessions', tag, summary: 'Signed-in devices', auth: 'user', response: s.sessionList,
    handler: (ctx, { userId, sessionId }) => service.listSessions(ctx, userId, sessionId),
  }),
  route({
    method: 'delete', path: '/v1/me/sessions/{id}', tag, summary: 'Sign a device out', auth: 'user', params: idParams,
    errors: ['NOT_FOUND'],
    handler: (ctx, { userId, params }) => service.revokeSession(ctx, userId, params.id),
  }),
  route({
    method: 'post', path: '/v1/me/devices', tag, summary: 'Register a push token', auth: 'user', limit: profileLimit,
    body: s.deviceBody,
    handler: (ctx, { userId, body }) => service.registerDevice(ctx, userId, body),
  }),
];
