import { HttpErrorResponse } from '@angular/common/http';

/** The API's error body: `{ code, message, details }`, plus the HTTP status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }

  /** Field errors from VALIDATION_FAILED as "field: message" lines. */
  get fieldErrors(): string[] {
    if (this.code !== 'VALIDATION_FAILED') return [];
    return Object.entries(this.details).map(([k, v]) => `${k}: ${v}`);
  }

  detailNumber(key: string): number | null {
    const v = this.details[key];
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
  }
}

const NETWORK = 'Cannot reach the server. Check that the API is running and try again.';

/** Turns anything thrown by HttpClient (or our own code) into an ApiError. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof HttpErrorResponse) {
    const body = err.error;
    if (body && typeof body === 'object' && typeof body.code === 'string') {
      return new ApiError(err.status, body.code, body.message ?? 'Something went wrong', body.details ?? {});
    }
    // status 0 = no response; 502-504 without a JSON body = the dev proxy could not reach the API
    if (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504) {
      return new ApiError(err.status, 'NETWORK_ERROR', NETWORK);
    }
    return new ApiError(err.status, 'HTTP_' + err.status, 'Something went wrong. Please try again.');
  }
  return new ApiError(0, 'UNKNOWN', err instanceof Error ? err.message : 'Something went wrong');
}

/** Readable text for an error, with friendlier wording for the codes users are likely to hit. */
export function errorText(err: unknown): string {
  const e = toApiError(err);
  const fields = e.fieldErrors;
  if (fields.length) return fields.join('\n');
  return FRIENDLY[e.code]?.(e) ?? e.message;
}

const FRIENDLY: Record<string, (e: ApiError) => string> = {
  INVALID_PIN: (e) => {
    const left = e.detailNumber('attemptsLeft');
    return left === null ? 'That PIN is incorrect.' : `That PIN is incorrect. ${left} attempt${left === 1 ? '' : 's'} left.`;
  },
  PIN_LOCKED: (e) => `Your PIN is locked after too many wrong tries. Try again in ${minutes(e)}, or reset it in Settings.`,
  PIN_NOT_SET: () => 'Set a transaction PIN in Settings before sending money.',
  ACCOUNT_LOCKED: (e) => `Too many wrong attempts. Try again in ${minutes(e)}.`,
  INSUFFICIENT_FUNDS: () => 'Not enough money in this account.',
  SELF_TRANSFER: () => 'You cannot send money to the same account.',
  CURRENCY_MISMATCH: (e) =>
    `That account holds ${e.details['recipientCurrency'] ?? 'another currency'}. Send from an account in the same currency.`,
  LIMIT_PER_TRANSFER: (e) => `This is above the per-transfer limit${e.details['perTransferMax'] ? ` of ${e.details['perTransferMax']}` : ''}.`,
  LIMIT_DAILY: () => 'This would go over today\'s transfer limit. It resets at midnight UTC.',
  RECIPIENT_NOT_FOUND: () => 'No active account has that number.',
  RECIPIENT_INACTIVE: () => 'That account cannot receive money right now.',
  CONCURRENT_UPDATE: () => 'The account was busy. Please try again.',
  RAIL_UNAVAILABLE: () => "The payment provider isn't responding. Please try again shortly.",
  RAIL_NOT_AVAILABLE: () => 'That payment method is not available right now.',
  OPERATOR_ONLY: () => 'Only bank operators can see this page.',
  INVALID_DESTINATION: (e) => e.message,
  INVALID_PAYER: (e) => e.message,
  RAIL_NO_PAYOUT: (e) => e.message,
};

function minutes(e: ApiError): string {
  const s = e.detailNumber('retryAfterSeconds');
  if (s === null) return 'a few minutes';
  const m = Math.ceil(s / 60);
  return m <= 1 ? 'about a minute' : `${m} minutes`;
}
