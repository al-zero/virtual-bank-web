import { Pipe, PipeTransform } from '@angular/core';

const LOCALE = 'en-US';

/** "$1,250.00", or "ZWG 1,250.00" for currencies without a symbol. Display only: no maths on these values. */
export function formatMoney(amount: number | string | null | undefined, currency: string): string {
  const n = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: 'currency',
      currency,
      // Yuan and yen share the narrow "¥"; the full symbol tells them apart (CN¥ and ¥).
      currencyDisplay: currency === 'CNY' ? 'symbol' : 'narrowSymbol',
    }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(amount: number | string | null | undefined, currency: string): string {
    return formatMoney(amount, currency);
  }
}

/** "1234 5678 90" — easier to read aloud and compare. */
export function groupAccountNumber(n: string | null | undefined): string {
  if (!n) return '';
  return n.replace(/^(\d{4})(\d{4})(\d+)$/, '$1 $2 $3');
}

@Pipe({ name: 'acct' })
export class AccountNumberPipe implements PipeTransform {
  transform(n: string | null | undefined): string {
    return groupAccountNumber(n);
  }
}

/** Users paste either the raw token or the whole link from the email/SMS. */
export function extractToken(input: string): string {
  const v = input.trim();
  const m = v.match(/[?&]token=([^&#\s]+)/);
  return m ? decodeURIComponent(m[1]) : v;
}

/** Decimals a currency has: none for yen, 2 for the rest. */
export function currencyDecimals(currency: string | null | undefined): number {
  return currency === 'JPY' ? 0 : 2;
}

/** One-tap amounts worth roughly the same in every currency. */
export function quickAmounts(currency: string | null | undefined): number[] {
  switch (currency) {
    case 'JPY':
      return [1000, 3000, 5000, 10000];
    case 'RUB':
      return [1000, 2000, 5000, 10000];
    case 'ZAR':
    case 'ZWG':
      return [100, 200, 500, 1000];
    case 'CNY':
    case 'AED':
    case 'SAR':
      return [50, 100, 200, 500];
    default:
      return [10, 20, 50, 100];
  }
}

/** What to tell someone whose amount has too many decimals. */
export function decimalsHint(currency: string | null | undefined): string {
  return currencyDecimals(currency) === 0
    ? `${currency} has no decimals. Enter a whole amount above zero.`
    : 'Enter an amount above zero with at most 2 decimals.';
}

/** `amount` at `rate`, rounded down to the target currency's smallest unit, like the API. */
export function convertAmount(amount: number, rate: number, currency: string): number {
  const unit = 10 ** currencyDecimals(currency);
  // toFixed first: 100 * 0.2723 * 100 is 2722.9999… in floating point and would lose a cent.
  return Math.floor(Number((amount * rate * unit).toFixed(6))) / unit;
}

/** An exchange rate for display: 4 decimals, or 6 for small ones such as 1 JPY = 0.006186 USD. */
export function formatRate(rate: number): string {
  return String(Number(rate.toFixed(rate < 0.1 ? 6 : 4)));
}

/** A positive amount with no more decimals than the currency has, as the API requires. */
export function parseAmount(input: string | number | null | undefined, currency?: string | null): number | null {
  const v = String(input ?? '').replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  if (currencyDecimals(currency) === 0 && /\.\d*[1-9]/.test(v)) return null;
  const n = Number(v);
  return n > 0 ? n : null;
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** "Today", "Yesterday" or "Mon 3 Nov" — used to group transaction lists. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** Same rule as the API's AccountNumbers: 10 digits, the last one a Luhn check digit. Catches most typos. */
export function isValidAccountNumber(n: string): boolean {
  if (!/^\d{10}$/.test(n)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(n[8 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10 === Number(n[9]);
}

/** Zimbabwe mobile number as 263XXXXXXXXX, or null. Accepts "0771 234 567", "+263 77 123 4567", "771234567". Mirrors the API. */
export function normalizeMsisdn(raw: string | null | undefined): string | null {
  let d = (raw ?? '').replace(/[\s()+-]/g, '');
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith('263')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^7\d{8}$/.test(d) ? '263' + d : null;
}

/** "263772000001" → "077 200 0001". */
export function formatMsisdn(msisdn: string): string {
  const n = msisdn.startsWith('263') ? '0' + msisdn.slice(3) : msisdn;
  return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n;
}
