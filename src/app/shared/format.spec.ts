import { dayLabel, extractToken, formatMoney, formatMsisdn, groupAccountNumber, initials, isValidAccountNumber, normalizeMsisdn, parseAmount } from './format';

describe('format', () => {
  it('formats USD with a symbol and ZWG with its code', () => {
    expect(formatMoney(1250, 'USD')).toBe('$1,250.00');
    expect(formatMoney('12.5', 'ZWG')).toMatch(/ZWG\s?12\.50/);
  });

  it('pulls the token out of a pasted link, or keeps a bare token', () => {
    expect(extractToken('http://localhost:8080/api/v1/auth/verify-email?token=abc%2D123&x=1')).toBe('abc-123');
    expect(extractToken('  rawtoken  ')).toBe('rawtoken');
  });

  it('accepts positive amounts with up to 2 decimals only', () => {
    expect(parseAmount('1,000.50')).toBe(1000.5);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('1.234')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('checks the Luhn digit like the API', () => {
    // 100000000 -> check digit 8 (computed by the API's algorithm)
    expect(isValidAccountNumber('1000000008')).toBe(true);
    expect(isValidAccountNumber('1000000009')).toBe(false);
    expect(isValidAccountNumber('123')).toBe(false);
  });

  it('groups account numbers and builds initials', () => {
    expect(groupAccountNumber('1023456789')).toBe('1023 4567 89');
    expect(initials('Tariro Chikwanha')).toBe('TC');
    expect(initials('')).toBe('?');
  });

  it('labels today and yesterday', () => {
    const now = new Date(2026, 10, 8, 12);
    expect(dayLabel(new Date(2026, 10, 8, 1).toISOString(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 7, 23).toISOString(), now)).toBe('Yesterday');
  });

  it('normalizeMsisdn accepts Zimbabwe mobiles the way the API does', () => {
    for (const s of ['0771234567', '+263 77 123 4567', '263771234567', '771234567']) {
      expect(normalizeMsisdn(s)).toBe('263771234567');
    }
    for (const s of ['', '0242123456', '27821234567', 'abc']) {
      expect(normalizeMsisdn(s)).toBeNull();
    }
    expect(formatMsisdn('263772000001')).toBe('077 200 0001');
  });
});
