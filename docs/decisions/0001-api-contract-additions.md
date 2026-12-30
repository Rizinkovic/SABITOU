# 0001: Additions to the shared API contract

Status: proposed, for the project owner to confirm.

The Project Overview lists the main endpoints. These were needed to meet rules written elsewhere
in the documents. `docs/openapi.yaml` is the full reference.

| Addition | Needed for |
| --- | --- |
| `GET /v1/me/username-available` | Live username check at sign-up |
| `DELETE /v1/me/sessions/{id}` | "Session list and revoke" |
| `POST /v1/me/email`, `/v1/me/email/confirm` | Confirmed email change |
| `POST /v1/quiz/sessions/{id}/cancel` | Leaving the app cancels the level |
| `GET /v1/clashes` | Seeing challenges when a notification was missed |
| `DELETE /v1/friends/requests/{id}` | Declining or withdrawing a request |
| `DELETE /v1/blocks/{id}` | Unblocking |
| `GET /internal/jobs/health` | Missed-heartbeat alert |

Readings of the contract:

- `/requests/{id}/accept` is `/v1/friends/requests/{id}/accept`.
- `POST /sync` is `/v1/sync`.
- There is no register endpoint: the first sign-in creates an account in onboarding, which is
  completed with `PATCH /v1/me`, `/me/username` and `/me/domain`.
- `POST /v1/matchmaking` both joins and polls.
- `POST /v1/clashes/{id}/accept` means "start my turn". The friend calls it to accept; in a
  turn-by-turn clash the challenger calls it for their own turn.

Two environment variables were added: `APP_LINK_URL` (email links) and `EMAIL_FROM`.
