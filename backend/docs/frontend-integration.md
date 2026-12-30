# Connecting the Android app

`openapi.yaml` lists every field. These are the points that differ from the current app code.

1. **Leagues use stars, not points.** `League.forPoints` in `Rules.kt` should take stars.
2. **Sign in first**, then run sign-up. The email comes from the account, so drop the email step.
3. **Save sign-up** with `PATCH /v1/me` (name, sex, birthDate, phone in `+2376…` form, country,
   consents), `PATCH /v1/me/username`, `PATCH /v1/me/domain`, `PATCH /v1/me/courses`.
   `missing` in the profile says what is left.
4. **Send codes, not list positions**: domain and course codes come from `GET /v1/bootstrap`.
5. **Options have ids.** Compare `correctOptionId`, not an index.
6. **A session holds two questions.** Append `upcoming` from each answer. `total` is the count.
7. **Send `shownAt` in server time**, using the offset from `serverNow`.
8. **Call `complete`** after the last answer, and `cancel` when the app is left.
9. **Send `x-device-id`**, a random id kept on the device, with every request.
10. **Push messages are data only**: `type` plus ids. The app writes the text.
11. **Tokens**: the access token lasts 15 minutes. Refresh once and replace both tokens; reusing
    an old refresh token signs the device out, so never refresh twice in parallel.
12. **Offline**: store packs, then `POST /v1/sync` with one `clientUuid` per attempt.
