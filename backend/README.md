# Sabitou

An endless, bilingual (English and French) quiz for Android that gets harder level after level.

## Features

Levels in 57 courses, offline play, weekly competition, live 1 vs 1, Friend Clash, friends and
24-hour chat, leagues and leaderboards. The backend implements these; the Android app currently
has the sign-up flow and sample quiz screens.

## Architecture

```mermaid
flowchart LR
  app[Android app] -->|HTTPS /v1| api[Express API]
  admin[Admin dashboard] --> api
  actions[GitHub Actions schedules] -->|/internal/jobs| api
  api --> db[(PostgreSQL on Neon)]
  api -->|background jobs only| groq[Groq]
  api --> fcm[Firebase Cloud Messaging]
  api --> mail[Resend]
```

No user request waits for the AI: questions are generated, verified and stored ahead of time.

## Repository layout

| Path | Contents |
| --- | --- |
| `android/` | Kotlin app |
| `backend/` | Express and TypeScript API, jobs, migrations |
| `docs/` | `openapi.yaml`, decisions, app integration notes |
| `.github/workflows/` | CI, scheduled jobs, backup |

## Local setup

### Backend

Needs Node 22 or later and PostgreSQL 15 or later.

```sh
cd backend
npm ci
cp ../.env.example .env    # fill in the required values
npm run db:migrate
npm run db:seed            # domains, courses, blueprints, facts, 125 computer opponents
npm run seed:questions     # needs GROQ_API_KEY
npm run dev
```

Tests use a throwaway database, which they **erase**:

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/sabitou_test npm test
```

After changing a route, run `npm run openapi` and commit `docs/openapi.yaml`.

Code is grouped by feature in `src/modules/<name>/`: `routes` declare the contract, `service`
files hold the rules, `repository` files the queries, `schema` files the request and response
shapes. Tables are defined in `src/db/schema.ts`; after changing them run `npm run db:generate`.

### Android

Open `android/` in Android Studio, or push and download the debug APK from the Actions run.

## Environment variables

See `.env.example`. `DATABASE_URL` (Neon pooled string), `JWT_SECRET`, `PACK_SIGNING_KEY`,
`JOB_SECRET`, `FIELD_ENCRYPTION_KEY` and `APP_LINK_URL` are required.

## Build and release

### Deploying the backend

1. Create Neon branches for production, development and test.
2. Run `npm run db:migrate` and `npm run db:seed` against production.
3. Deploy `backend/` as a Vercel project (root directory `backend`), with the variables above,
   in the region closest to the database.
4. In GitHub, add the secrets `API_URL` and `JOB_SECRET`, then run the `rollup` job once to
   open the competition weeks.
5. Point an uptime monitor at `GET /internal/jobs/health` with the `x-job-secret` header.
   GitHub turns schedules off after 60 days without repository activity.

Vercel Hobby is for non-commercial use, and ads count as commercial. Only `backend/api/` and
`backend/vercel.json` are host-specific; elsewhere run `npm run build && npm start`.

### Changing a game rule

Insert a row in `config`: the key is a section of `backend/src/core/config.ts` and the value
replaces that whole section.

### Backups

The `database backup` workflow needs `BACKUP_DATABASE_URL` (direct, not pooled),
`BACKUP_PASSPHRASE`, `BACKUP_REPO` (a private `owner/name` with a `main` branch) and
`BACKUP_TOKEN`. To restore into an empty database:

```sh
gpg --decrypt sabitou-YYYY-MM-DD.pgc.gpg > dump.pgc
pg_restore --no-owner --dbname "$TARGET_URL" dump.pgc
```

## Security reporting

See [SECURITY.md](SECURITY.md).

## Support

[t.me/songtechnologies](https://t.me/songtechnologies) · Developer: rsongrichard@gmail.com
