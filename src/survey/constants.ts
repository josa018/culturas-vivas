/**
 * Declarative constants for visitor satisfaction survey validation and submission.
 */
export const SURVEY_CONSTANTS = {
  ENDPOINTS: {
    SUBMIT: "/api/survey/submit",
  },
  RATING: {
    MIN: 1,
    MAX: 5,
    DEFAULT: 5,
  },
  FEEDBACK: {
    MAX_LENGTH: 500,
    TEXTAREA_ROWS: 3,
  },
  THANK_YOU_AUTO_RETURN_MS: 3500,
  HTTP_STATUS: {
    CREATED: 201,
    BAD_REQUEST: 400,
    NOT_FOUND: 404,
    METHOD_NOT_ALLOWED: 405,
    CONFLICT: 409,
    INTERNAL_SERVER_ERROR: 500,
  },
} as const;

export const SURVEY_OFFLINE_QUEUE_TOKENS = {
  STORAGE_KEY: "cv_offline_survey_queue",
  MAX_ENTRIES: 50,
  TERMINAL_HTTP_STATUSES: [
    SURVEY_CONSTANTS.HTTP_STATUS.BAD_REQUEST,
    SURVEY_CONSTANTS.HTTP_STATUS.NOT_FOUND,
    SURVEY_CONSTANTS.HTTP_STATUS.CONFLICT,
  ] as readonly number[],
} as const;
