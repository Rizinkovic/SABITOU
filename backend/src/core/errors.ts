/** Every code the API can return. Clients translate these; the server never sends prose. */
export const ERRORS = {
  VALIDATION_FAILED: 400,
  CONSENT_REQUIRED: 400,
  AGE_RESTRICTED: 403,
  UNAUTHENTICATED: 401,
  TOKEN_INVALID: 401,
  REAUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  ONBOARDING_REQUIRED: 403,
  LEVEL_LOCKED: 403,
  COURSE_NOT_AVAILABLE: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  USERNAME_TAKEN: 409,
  USERNAME_CHANGE_TOO_SOON: 409,
  EMAIL_TAKEN: 409,
  BIRTH_DATE_LOCKED: 409,
  SESSION_CLOSED: 409,
  SESSION_INCOMPLETE: 409,
  ALREADY_ANSWERED: 409,
  OUT_OF_ORDER: 409,
  QUESTION_NOT_OPEN: 409,
  ROUND_LOCKED: 409,
  ROUND_ALREADY_STARTED: 409,
  MATCH_CLOSED: 409,
  PACK_INVALID: 422,
  PACK_EXPIRED: 422,
  IMPLAUSIBLE_ATTEMPT: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  NOT_ENOUGH_QUESTIONS: 503,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode) {
    super(code);
    this.status = ERRORS[code];
  }
}

export function fail(code: ErrorCode): never {
  throw new AppError(code);
}
