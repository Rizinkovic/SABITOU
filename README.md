# Sabitou

Sabitou is an Android learning and quiz app built around short levels, competition, and progress. This repository contains the Android application and its Node.js backend.

> **Project status:** development and testing. The debug APK is for testing only; it is not a production release. Some planned features are not implemented yet.

## Repository structure

- `android/` — native Android application (Kotlin, Jetpack Compose).
- `backend/` — Express and TypeScript API.
- `.github/workflows/` — GitHub Actions workflows, including the debug APK build.

## Current functionality

The current test plan covers:

- Google sign-in and account registration.
- Profile customisation (avatar and colour).
- Quiz levels, timer, sounds, vibration, and results.
- Competition rounds and leaderboard.
- Friend requests, 1-vs-1 challenges, and Friend Clash.
- French and English, dark theme, session settings, and logout.

Offline play and chat are not implemented yet. Check the app before relying on any feature listed above; this is an evolving build.

## Technology

- **Android:** Kotlin, Jetpack Compose, AndroidX Credentials / Google Sign-In.
- **Backend:** Node.js 22+, TypeScript, Express 5.
- **Database:** PostgreSQL with Drizzle ORM (Neon is used for hosted PostgreSQL).
- **Authentication:** Google OAuth; backend sessions use JWT.
- **Question generation:** Groq API.
- **Optional services:** Resend for email links and Firebase Cloud Messaging for push notifications.

## Requirements

- Node.js 22 or later.
- Git.
- JDK 17 for Android signing-key utilities and Android builds.
- A PostgreSQL database (a Neon project is suitable).
- A Groq API key to generate quiz questions.
- A Google Cloud project configured for OAuth.

## Run the backend locally

The recommended workflow is to run the API on your computer first, then connect the Android app to it over the same Wi-Fi network.

1. Create a PostgreSQL database and copy its **pooled** connection string. Keep the `sslmode=require` parameter.
2. Copy the example environment file:

   ```powershell
   cd backend
   Copy-Item .env.example .env
   ```

3. Fill in the required values in `backend/.env`:

   | Variable | Purpose |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection string |
   | `JWT_SECRET` | Secret used to sign session tokens |
   | `PACK_SIGNING_KEY` | Secret used to sign question packs |
   | `JOB_SECRET` | Secret for protected internal jobs |
   | `FIELD_ENCRYPTION_KEY` | 32-byte key used to encrypt sensitive fields |
   | `APP_LINK_URL` | App link URL used by the email-link flow |
   | `GOOGLE_CLIENT_ID` | Google **Web application** OAuth client ID |
   | `GROQ_API_KEY` | Groq API key for question generation |

   Generate independent secrets; do not reuse one value for multiple variables. For example, in PowerShell:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
   ```

   Run that for `JWT_SECRET`, `PACK_SIGNING_KEY`, and `JOB_SECRET`. Generate `FIELD_ENCRYPTION_KEY` separately with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Store the values safely. **Do not lose the field-encryption key:** data encrypted with it cannot be read if the key is lost. Use the same key wherever the same database is accessed.

   `EMAIL_API_KEY`, `EMAIL_FROM`, and `FCM_SERVICE_ACCOUNT` are optional until email-link authentication or push notifications are configured. Set `ADMIN_ORIGIN` only when configuring the admin origin expected by the backend.

4. Install dependencies and initialise the database:

   ```powershell
   npm ci
   npm run db:migrate
   npm run db:seed
   ```

5. Start the API:

   ```powershell
   npm run dev
   ```

6. To populate quiz questions, run this separately:

   ```powershell
   npm run seed:questions -- 20
   ```

   Question seeding is not required just to test sign-in.

### Test from an Android phone

1. Keep the backend running on your computer.
2. Connect the phone and computer to the same Wi-Fi network.
3. Find the computer's local IPv4 address with `ipconfig`.
4. Configure the Android build's `SABITOU_API_URL` to use that address, including port 3000 and a trailing slash. For example: `http://192.168.1.20:3000/`.
5. Open `http://YOUR_PC_IP:3000/v1/bootstrap` in the phone's browser. A JSON response confirms that the phone can reach the API.

Allow Node.js through Windows Firewall on private networks if prompted. A local IP address is only an example; use the address shown by `ipconfig`.

## Google Sign-In setup

In Google Cloud Console, select the project and configure the OAuth consent screen:

1. Choose **External** for an app used by people outside a Google Workspace organisation.
2. Keep the app in **Testing** while developing and add your Google account as a test user.
3. Create a **Web application** OAuth client. Use its client ID as `GOOGLE_CLIENT_ID` in the backend environment and the corresponding GitHub Actions variable.
4. Create an **Android** OAuth client with package name `com.songtechnologies.sabitou` and the SHA-1 fingerprint of the signing certificate used for the build. The Android client ID is not the value used for `GOOGLE_CLIENT_ID`.

For a consistent debug signing certificate, generate and retain a debug keystore, then use its SHA-1 when registering the Android client. The certificate used by the installed APK must match the registered fingerprint.

## Build a debug APK with GitHub Actions

After pushing the repository to GitHub, open **Settings → Secrets and variables → Actions** and configure the workflow values:

| Type | Name | Value |
| --- | --- | --- |
| Variable | `SABITOU_API_URL` | Reachable API URL, with trailing slash |
| Variable | `GOOGLE_CLIENT_ID` | Google Web application client ID |
| Variable | `APP_LINK_HOST` | Host used for app links, e.g. `sabitou.srichard.site` |
| Secret | `DEBUG_KEYSTORE_BASE64` | Base64-encoded debug keystore |

Then open **Actions → Build Debug APK → Run workflow**. Download the generated `sabitou-debug-apk` artifact, extract it, and install the APK on the test phone.

The first Android build may fail if the Android project has not been compiled before. If it does, inspect the workflow logs and fix the reported build error before retrying.

## Deploy the backend

Deploy only after local API and phone tests pass.

1. Create a separate production branch/database for Neon and apply migrations and seeds using its connection string.
2. Import the repository into Vercel. Set the root directory to `backend` and the framework preset to **Other**.
3. Configure the backend environment variables in Vercel, using the production database URL and production secrets.
4. Choose a function region close to the database (Frankfurt is suggested for a Frankfurt Neon database).
5. Deploy and check `https://YOUR-PROJECT.vercel.app/v1/bootstrap`.
6. Add the GitHub Actions secrets `API_URL` and `JOB_SECRET` for scheduled jobs, then enable the relevant workflows.
7. Update `SABITOU_API_URL` to the deployed API URL and rebuild the Android app.

Vercel Hobby is for non-commercial use. Review the plan terms before enabling advertising or other commercial use.

## Before a public release

- Offline play, chat, forced updates, and ads still need implementation.
- The current debug APK is for testing only; a signed release build workflow is not yet available.
- Publish a privacy policy and terms of service.
- Register the Android package name and signing key with Android developer verification.
- Review applicable data-protection requirements, including Cameroon’s Law 2024/017 and requirements relating to users under 18.

## Security

- Never commit `.env`, keystores, Firebase service-account keys, or other credentials.
- Keep production secrets separate from local development secrets.
- If a secret is exposed, rotate it and update every environment that uses it.
