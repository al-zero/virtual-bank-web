import { HttpErrorResponse } from '@angular/common/http';
import { errorText, toApiError } from './api-error';

const http = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('api errors', () => {
  it('reads the API error body', () => {
    const e = toApiError(http(423, { code: 'ACCOUNT_LOCKED', message: 'Locked', details: { retryAfterSeconds: 600 } }));
    expect(e.code).toBe('ACCOUNT_LOCKED');
    expect(e.detailNumber('retryAfterSeconds')).toBe(600);
    expect(errorText(e)).toContain('10 minutes');
  });

  it('treats no response or a dead proxy as a network error', () => {
    expect(toApiError(http(0, null)).code).toBe('NETWORK_ERROR');
    expect(toApiError(http(504, 'Gateway Timeout')).code).toBe('NETWORK_ERROR');
  });

  it('lists validation errors per field', () => {
    const text = errorText(http(400, { code: 'VALIDATION_FAILED', message: 'x', details: { pin: 'must be exactly 6 digits' } }));
    expect(text).toBe('pin: must be exactly 6 digits');
  });

  it('shows PIN attempts left', () => {
    expect(errorText(http(422, { code: 'INVALID_PIN', message: 'x', details: { attemptsLeft: 1 } }))).toContain('1 attempt left');
  });
});
