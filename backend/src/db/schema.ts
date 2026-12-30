import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, customType, date, index, integer, jsonb, pgTable, primaryKey,
  smallint, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const citext = customType<{ data: string }>({ dataType: () => 'citext' });
const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => at('created_at').notNull().defaultNow();
const id = () => uuid('id').primaryKey();

// Catalogue

export const domains = pgTable('domains', {
  code: text('code').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameFr: text('name_fr').notNull(),
  sort: smallint('sort').notNull(),
});

export const courses = pgTable('courses', {
  code: text('code').primaryKey(),
  domainCode: text('domain_code').references(() => domains.code, { onDelete: 'restrict' }),
  isAdditional: boolean('is_additional').notNull().default(false),
  nameEn: text('name_en').notNull(),
  nameFr: text('name_fr').notNull(),
  status: text('status', { enum: ['proposed', 'active'] }).notNull().default('proposed'),
  sort: smallint('sort').notNull().default(0),
}, (t) => [check('courses_status_check', sql`${t.status} in ('proposed','active')`)]);

export const courseBlueprints = pgTable('course_blueprints', {
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'cascade' }),
  band: smallint('band').notNull(),
  topics: jsonb('topics').$type<string[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.courseCode, t.band] })]);

// Identity

export const users = pgTable('users', {
  id: id(),
  email: citext('email').notNull().unique(),
  username: citext('username').unique(),
  name: text('name'),
  sex: text('sex', { enum: ['female', 'male'] }),
  birthDate: date('birth_date', { mode: 'string' }),
  phoneEncrypted: text('phone_encrypted'),
  country: text('country'),
  domainCode: text('domain_code').references(() => domains.code, { onDelete: 'restrict' }),
  bio: text('bio').notNull().default(''),
  avatarId: smallint('avatar_id').notNull().default(1),
  colorId: smallint('color_id').notNull().default(1),
  language: text('language', { enum: ['en', 'fr'] }).notNull().default('en'),
  isBot: boolean('is_bot').notNull().default(false),
  status: text('status', { enum: ['onboarding', 'active', 'disabled', 'deleted'] }).notNull().default('onboarding'),
  notificationPrefs: jsonb('notification_prefs').$type<Record<string, boolean>>().notNull().default({}),
  progressEpoch: integer('progress_epoch').notNull().default(0),
  usernameChangedAt: at('username_changed_at'),
  lastActiveAt: at('last_active_at').notNull().defaultNow(),
  deletedAt: at('deleted_at'),
  createdAt: createdAt(),
}, (t) => [
  check('users_sex_check', sql`${t.sex} in ('female','male')`),
  check('users_language_check', sql`${t.language} in ('en','fr')`),
  check('users_status_check', sql`${t.status} in ('onboarding','active','disabled','deleted')`),
  check('users_bio_check', sql`char_length(${t.bio}) <= 160`),
  index('users_username_trgm_idx').using('gin', sql`(${t.username}::text) gin_trgm_ops`),
]);

const userRef = (name: string) => uuid(name).notNull().references(() => users.id, { onDelete: 'cascade' });

export const userCourses = pgTable('user_courses', {
  userId: userRef('user_id'),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.userId, t.courseCode] })]);

export const authIdentities = pgTable('auth_identities', {
  provider: text('provider', { enum: ['google'] }).notNull(),
  subject: text('subject').notNull(),
  userId: userRef('user_id'),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.provider, t.subject] })]);

export const refreshTokens = pgTable('refresh_tokens', {
  id: id(),
  userId: userRef('user_id'),
  familyId: uuid('family_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  deviceName: text('device_name'),
  expiresAt: at('expires_at').notNull(),
  rotatedAt: at('rotated_at'),
  revokedAt: at('revoked_at'),
  createdAt: createdAt(),
}, (t) => [index('refresh_tokens_user_idx').on(t.userId), index('refresh_tokens_family_idx').on(t.familyId)]);

export const emailTokens = pgTable('email_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  email: citext('email').notNull(),
  purpose: text('purpose', { enum: ['sign_in', 'change_email'] }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  language: text('language', { enum: ['en', 'fr'] }).notNull(),
  expiresAt: at('expires_at').notNull(),
  usedAt: at('used_at'),
  createdAt: createdAt(),
});

export const devices = pgTable('devices', {
  fcmToken: text('fcm_token').primaryKey(),
  userId: userRef('user_id'),
  platform: text('platform', { enum: ['android', 'ios'] }).notNull(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index('devices_user_idx').on(t.userId)]);

export const consents = pgTable('consents', {
  userId: userRef('user_id'),
  kind: text('kind', { enum: ['terms', 'privacy', 'parental'] }).notNull(),
  version: text('version').notNull(),
  acceptedAt: at('accepted_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.version] })]);

// Content

export const questions = pgTable('questions', {
  id: id(),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'cascade' }),
  band: smallint('band').notNull(),
  difficulty: smallint('difficulty').notNull(),
  timeLimitSec: smallint('time_limit_sec').notNull(),
  status: text('status', { enum: ['pending_review', 'active', 'quarantined', 'rejected'] }).notNull(),
  contentHash: text('content_hash').notNull().unique(),
  model: text('model').notNull(),
  servedCount: integer('served_count').notNull().default(0),
  correctCount: integer('correct_count').notNull().default(0),
  reportCount: integer('report_count').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [
  check('questions_band_check', sql`${t.band} between 1 and 6`),
  check('questions_time_check', sql`${t.timeLimitSec} between 5 and 60`),
  index('questions_selection_idx').on(t.courseCode, t.band, t.status),
]);

export const questionTexts = pgTable('question_texts', {
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  lang: text('lang', { enum: ['en', 'fr'] }).notNull(),
  text: text('text').notNull(),
  options: jsonb('options').$type<{ id: string; text: string }[]>().notNull(),
  correctId: text('correct_id').notNull(),
  explanation: text('explanation').notNull(),
}, (t) => [
  primaryKey({ columns: [t.questionId, t.lang] }),
  index('question_texts_trgm_idx').using('gin', sql`${t.text} gin_trgm_ops`),
]);

export const questionReports = pgTable('question_reports', {
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  userId: userRef('user_id'),
  reason: text('reason').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.questionId, t.userId] })]);

export const facts = pgTable('facts', {
  id: id(),
  textEn: text('text_en').notNull().unique(),
  textFr: text('text_fr').notNull(),
  active: boolean('active').notNull().default(true),
});

// Play

export type IssuedQuestion = { questionId: string; timeLimitSec: number };
export type SessionResult = {
  correct: number; total: number; passed: boolean; pointsAwarded: number; starsAwarded: number;
};

export const quizSessions = pgTable('quiz_sessions', {
  id: id(),
  userId: userRef('user_id'),
  clientUuid: uuid('client_uuid').notNull(),
  mode: text('mode', { enum: ['quiz', 'competition', 'offline'] }).notNull(),
  courseCode: text('course_code').references(() => courses.code, { onDelete: 'restrict' }),
  level: integer('level'),
  language: text('language', { enum: ['en', 'fr'] }).notNull(),
  state: text('state', { enum: ['active', 'completed', 'cancelled'] }).notNull().default('active'),
  issued: jsonb('issued').$type<IssuedQuestion[]>().notNull(),
  answeredCount: smallint('answered_count').notNull().default(0),
  correctCount: smallint('correct_count').notNull().default(0),
  lastAnsweredAt: at('last_answered_at'),
  result: jsonb('result').$type<SessionResult>(),
  createdAt: createdAt(),
  completedAt: at('completed_at'),
}, (t) => [
  unique('quiz_sessions_client_uuid_unique').on(t.userId, t.clientUuid),
  index('quiz_sessions_user_state_idx').on(t.userId, t.state),
]);

export const answers = pgTable('answers', {
  sessionId: uuid('session_id').notNull().references(() => quizSessions.id, { onDelete: 'cascade' }),
  position: smallint('position').notNull(),
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  choiceId: text('choice_id'),
  correct: boolean('correct').notNull(),
  timedOut: boolean('timed_out').notNull(),
  elapsedMs: integer('elapsed_ms').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.sessionId, t.position] }), index('answers_created_idx').on(t.createdAt)]);

export const levelProgress = pgTable('level_progress', {
  userId: userRef('user_id'),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'restrict' }),
  highestLevel: integer('highest_level').notNull(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.courseCode] })]);

/** Lifetime counters, kept so that old answers can be pruned. */
export const courseStats = pgTable('course_stats', {
  userId: userRef('user_id'),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'restrict' }),
  sessions: integer('sessions').notNull().default(0),
  answered: integer('answered').notNull().default(0),
  correct: integer('correct').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.courseCode] })]);

export const seenQuestions = pgTable('seen_questions', {
  userId: userRef('user_id'),
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  seenAt: at('seen_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.questionId] })]);

// Economy

export const ledger = pgTable('ledger', {
  id: id(),
  userId: userRef('user_id'),
  kind: text('kind', { enum: ['points', 'stars'] }).notNull(),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  reference: text('reference'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  createdAt: createdAt(),
}, (t) => [
  check('ledger_kind_check', sql`${t.kind} in ('points','stars')`),
  index('ledger_user_idx').on(t.userId, t.createdAt),
]);

export const userTotals = pgTable('user_totals', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  domainCode: text('domain_code').references(() => domains.code, { onDelete: 'restrict' }),
  points: bigint('points', { mode: 'number' }).notNull().default(0),
  stars: bigint('stars', { mode: 'number' }).notNull().default(0),
  league: smallint('league').notNull().default(0),
  starsReachedAt: at('stars_reached_at').notNull().defaultNow(),
}, (t) => [index('user_totals_leaderboard_idx').on(t.league, t.domainCode, t.stars.desc(), t.starsReachedAt)]);

export const leagueHistory = pgTable('league_history', {
  id: id(),
  userId: userRef('user_id'),
  fromLeague: smallint('from_league').notNull(),
  toLeague: smallint('to_league').notNull(),
  createdAt: createdAt(),
});

export const weeklyScores = pgTable('weekly_scores', {
  weekStart: date('week_start', { mode: 'string' }).notNull(),
  userId: userRef('user_id'),
  stars: integer('stars').notNull().default(0),
  reachedAt: at('reached_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.weekStart, t.userId] }), index('weekly_scores_rank_idx').on(t.weekStart, t.stars.desc())]);

// Competition

export const weeks = pgTable('weeks', {
  weekStart: date('week_start', { mode: 'string' }).primaryKey(),
  opensAt: at('opens_at').notNull(),
  closesAt: at('closes_at').notNull(),
  closedAt: at('closed_at'),
});

export const rounds = pgTable('rounds', {
  id: id(),
  weekStart: date('week_start', { mode: 'string' }).notNull().references(() => weeks.weekStart, { onDelete: 'cascade' }),
  domainCode: text('domain_code').notNull().references(() => domains.code, { onDelete: 'cascade' }),
  number: smallint('number').notNull(),
  opensAt: at('opens_at').notNull(),
}, (t) => [unique('rounds_week_domain_number_unique').on(t.weekStart, t.domainCode, t.number)]);

export const roundQuestions = pgTable('round_questions', {
  roundId: uuid('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  position: smallint('position').notNull(),
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.roundId, t.position] }), index('round_questions_question_idx').on(t.questionId)]);

export const roundEntries = pgTable('round_entries', {
  userId: userRef('user_id'),
  roundId: uuid('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').notNull().references(() => quizSessions.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['started', 'completed', 'forfeited'] }).notNull().default('started'),
  correct: smallint('correct').notNull().default(0),
  stars: smallint('stars').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.roundId] }), uniqueIndex('round_entries_session_idx').on(t.sessionId)]);

// Social

export const friendships = pgTable('friendships', {
  userLow: userRef('user_low'),
  userHigh: userRef('user_high'),
  createdAt: createdAt(),
}, (t) => [
  primaryKey({ columns: [t.userLow, t.userHigh] }),
  check('friendships_order_check', sql`${t.userLow} < ${t.userHigh}`),
  index('friendships_high_idx').on(t.userHigh),
]);

export const friendRequests = pgTable('friend_requests', {
  id: id(),
  fromUser: userRef('from_user'),
  toUser: userRef('to_user'),
  autoAcceptAt: at('auto_accept_at'),
  createdAt: createdAt(),
}, (t) => [
  unique('friend_requests_pair_unique').on(t.fromUser, t.toUser),
  check('friend_requests_self_check', sql`${t.fromUser} <> ${t.toUser}`),
  index('friend_requests_to_idx').on(t.toUser),
]);

export const blocks = pgTable('blocks', {
  blockerId: userRef('blocker_id'),
  blockedId: userRef('blocked_id'),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('blocks_blocked_idx').on(t.blockedId)]);

export const reports = pgTable('reports', {
  id: id(),
  reporterId: userRef('reporter_id'),
  targetId: userRef('target_id'),
  reason: text('reason').notNull(),
  messageText: text('message_text'),
  status: text('status', { enum: ['open', 'closed'] }).notNull().default('open'),
  createdAt: createdAt(),
});

export const chatMessages = pgTable('chat_messages', {
  id: id(),
  senderId: userRef('sender_id'),
  recipientId: userRef('recipient_id'),
  clientId: uuid('client_id').notNull(),
  bodyEncrypted: text('body_encrypted').notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique('chat_messages_client_unique').on(t.senderId, t.clientId),
  index('chat_messages_recipient_idx').on(t.recipientId, t.createdAt),
  index('chat_messages_expiry_idx').on(t.expiresAt),
]);

// Live

export type PlannedAnswer = { choiceId: string; delayMs: number };

export const matches = pgTable('matches', {
  id: id(),
  mode: text('mode', { enum: ['duel', 'clash'] }).notNull(),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'restrict' }),
  state: text('state', { enum: ['pending', 'active', 'finished', 'expired'] }).notNull(),
  live: boolean('live').notNull(),
  issued: jsonb('issued').$type<IssuedQuestion[]>().notNull(),
  winnerId: uuid('winner_id').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: at('expires_at').notNull(),
  finishedAt: at('finished_at'),
  createdAt: createdAt(),
}, (t) => [index('matches_state_idx').on(t.state, t.expiresAt)]);

export const matchPlayers = pgTable('match_players', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  userId: userRef('user_id'),
  seat: smallint('seat').notNull(),
  startAt: at('start_at'),
  lastSeenAt: at('last_seen_at'),
  forfeited: boolean('forfeited').notNull().default(false),
  score: smallint('score').notNull().default(0),
  totalMs: integer('total_ms').notNull().default(0),
  plan: jsonb('plan').$type<PlannedAnswer[]>(),
}, (t) => [primaryKey({ columns: [t.matchId, t.userId] }), index('match_players_user_idx').on(t.userId)]);

export const matchAnswers = pgTable('match_answers', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  userId: userRef('user_id'),
  position: smallint('position').notNull(),
  choiceId: text('choice_id'),
  correct: boolean('correct').notNull(),
  elapsedMs: integer('elapsed_ms').notNull(),
  answeredAt: at('answered_at').notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.userId, t.position] })]);

export const matchmakingQueue = pgTable('matchmaking_queue', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  courseCode: text('course_code').notNull().references(() => courses.code, { onDelete: 'cascade' }),
  league: smallint('league').notNull(),
  botAfter: at('bot_after').notNull(),
  lastPollAt: at('last_poll_at').notNull(),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'cascade' }),
}, (t) => [index('matchmaking_pairing_idx').on(t.courseCode, t.league, t.lastPollAt)]);

export const botProfiles = pgTable('bot_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  accuracy: smallint('accuracy_percent').notNull(),
  minDelayMs: integer('min_delay_ms').notNull(),
  maxDelayMs: integer('max_delay_ms').notNull(),
  weeklyStarCap: integer('weekly_star_cap').notNull(),
}, (t) => [check('bot_accuracy_check', sql`${t.accuracy} between 0 and 100`)]);

// Operations

export const config = pgTable('config', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const rateLimits = pgTable('rate_limits', {
  key: text('key').notNull(),
  windowStart: at('window_start').notNull(),
  count: integer('count').notNull().default(1),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const notifications = pgTable('notifications', {
  id: id(),
  userId: userRef('user_id'),
  type: text('type', { enum: ['friend_request', 'chat_message', 'clash_invite', 'competition_open', 'league_up'] }).notNull(),
  data: jsonb('data').$type<Record<string, string>>().notNull(),
  dedupeKey: text('dedupe_key').notNull().unique(),
  dueAt: at('due_at').notNull(),
  sentAt: at('sent_at'),
  createdAt: createdAt(),
}, (t) => [index('notifications_due_idx').on(t.sentAt, t.dueAt)]);

export const integrityFlags = pgTable('integrity_flags', {
  id: id(),
  userId: userRef('user_id'),
  kind: text('kind', { enum: ['impossible_speed', 'accuracy_jump', 'repeated_forfeits', 'repeated_opponent'] }).notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull(),
  status: text('status', { enum: ['open', 'resolved'] }).notNull().default('open'),
  createdAt: createdAt(),
});

export const events = pgTable('events', {
  id: id(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('events_created_idx').on(t.createdAt)]);

export const dailyStats = pgTable('daily_stats', {
  day: date('day', { mode: 'string' }).notNull(),
  metric: text('metric').notNull(),
  value: bigint('value', { mode: 'number' }).notNull(),
}, (t) => [primaryKey({ columns: [t.day, t.metric] })]);

export const aiUsage = pgTable('ai_usage', {
  day: date('day', { mode: 'string' }).notNull(),
  model: text('model').notNull(),
  requests: integer('requests').notNull().default(0),
  tokens: integer('tokens').notNull().default(0),
  blockedUntil: at('blocked_until'),
}, (t) => [primaryKey({ columns: [t.day, t.model] })]);

export const admins = pgTable('admins', {
  id: id(),
  email: citext('email').notNull().unique(),
  role: text('role', { enum: ['owner', 'reviewer'] }).notNull(),
  createdAt: createdAt(),
});

export const auditLog = pgTable('audit_log', {
  id: id(),
  actorId: uuid('actor_id'),
  action: text('action').notNull(),
  target: text('target'),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});

export const jobLocks = pgTable('job_locks', {
  name: text('name').primaryKey(),
  lockedUntil: at('locked_until').notNull(),
});

export const jobRuns = pgTable('job_runs', {
  id: id(),
  name: text('name').notNull(),
  startedAt: at('started_at').notNull(),
  finishedAt: at('finished_at'),
  ok: boolean('ok'),
  details: jsonb('details').$type<Record<string, unknown>>(),
}, (t) => [index('job_runs_name_idx').on(t.name, t.startedAt.desc())]);
