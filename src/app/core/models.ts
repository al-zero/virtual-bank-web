/** Shapes returned by the Spring Boot API (virtual-bank-api). The API is the source of truth. */

export const API = '/api/v1';

/** Currencies configured in the API (`app.accounts.currencies`). */
export const SUPPORTED_CURRENCIES = ['USD', 'ZWG', 'AED', 'ZAR', 'GBP', 'SAR', 'CNY', 'JPY', 'RUB'] as const;

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  tokenType: string;
}

export type UserStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED';
export type AccountStatus = 'PENDING' | 'ACTIVE' | 'FROZEN';

export interface Profile {
  id: number;
  fullName: string;
  email: string;
  mobile: string;
  status: UserStatus;
  tier: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  pinSet: boolean;
  /** Bank operator: may open operator views such as the bank's PayPal account. */
  operator?: boolean;
}

export interface SecurityEvent {
  type: string;
  ip: string | null;
  details: string | null;
  at: string;
}

export interface Account {
  accountNumber: string;
  currency: string;
  status: AccountStatus;
  balance: number;
}

export interface TransferLimits {
  perTransferMax: number;
  dailyMax: number;
  usedToday: number;
  remainingToday: number;
}

export interface AccountDetails extends Account {
  createdAt: string;
  transferLimits: TransferLimits;
}

export interface Transaction {
  reference: string;
  /** PAYIN is a top-up through a payment rail; counterpartyName is the rail, e.g. "PayPal". */
  type: 'TRANSFER' | 'FUNDING' | 'PAYIN' | 'PAYOUT' | 'PAYOUT_RETURNED' | 'FX';
  direction: 'DEBIT' | 'CREDIT';
  /** Always positive; `direction` says which way it went. */
  amount: number;
  balanceAfter: number;
  counterpartyName: string;
  counterpartyAccount: string | null;
  description: string | null;
  createdAt: string;
}

export interface TransactionPage {
  items: Transaction[];
  page: number;
  size: number;
  hasMore: boolean;
}

export interface Recipient {
  accountNumber: string;
  currency: string;
  holderName: string;
}

export interface TransferRequest {
  fromAccountNumber: string;
  toAccountNumber: string;
  amount: number;
  description?: string;
  pin: string;
}

export interface TransferResult {
  reference: string;
  status: string;
  currency: string;
  amount: number;
  fromAccountNumber: string;
  toAccountNumber: string;
  recipientName: string;
  description: string | null;
  balanceAfter: number;
  createdAt: string;
}

/** A payment provider the API has switched on (GET /rails). */
export interface Rail {
  code: string;
  name: string;
  canPayIn: boolean;
  canPayOut: boolean;
  currencies: string[];
  /** Moves no real money (local development, or a labelled simulated payout). */
  simulated: boolean;
  /** What a withdrawal asks for: a PayPal EMAIL, a mobile wallet PHONE number, or free TEXT. Null when the rail cannot pay out. */
  payoutDestination: 'EMAIL' | 'PHONE' | 'TEXT' | null;
  /** How a top-up is approved: on the provider's page (REDIRECT) or with a PIN on the phone (PHONE, needs a payer number). */
  payInMethod: 'REDIRECT' | 'PHONE' | null;
}

export type TopUpStatus = 'CREATED' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface TopUp {
  id: string;
  rail: string;
  railName: string;
  simulated: boolean;
  status: TopUpStatus;
  amount: number;
  currency: string;
  accountNumber: string;
  /** Where the user approves the payment; only while CREATED. */
  approvalUrl: string | null;
  /** Ledger reference once COMPLETED. */
  reference: string | null;
  failureReason: string | null;
  createdAt: string;
}

/** Operators only: the bank's own account at a payment provider, set against our ledger. */
export interface RailAccount {
  rail: string;
  name: string;
  asOf: string;
  days: number;
  balances: { currency: string; primary: boolean; total: number | null; available: number | null; withheld: number | null }[];
  transactions: {
    id: string;
    type: string;
    status: string;
    amount: number | null;
    currency: string;
    fee: number | null;
    payerName: string | null;
    payerEmail: string | null;
    at: string | null;
    matchedTopUp: { id: string; status: TopUpStatus; amount: number } | null;
  }[];
  /**
   * Both figures are for asOf (the provider's report time): expected = our ledger then, reported = the provider then.
   * expectedNow is the ledger today, including payments the provider has not reported yet.
   */
  ledger: { currency: string; expected: number; reported: number | null; difference: number | null; asOf: string | null; expectedNow: number }[];
  openTopUps: number;
  warnings: string[];
}

/** A withdrawal. CREATED: the money is held and the rail is still sending it; FAILED: it came back to the account. */
export interface Withdrawal {
  id: string;
  rail: string;
  railName: string;
  simulated: boolean;
  status: TopUpStatus;
  amount: number;
  currency: string;
  accountNumber: string;
  destination: string;
  /** The provider's own word, e.g. UNCLAIMED (sent; the recipient has not accepted it yet). */
  providerStatus: string | null;
  reference: string | null;
  failureReason: string | null;
  createdAt: string;
}

/**
 * A move between rails, e.g. PayPal in and EcoCash out, through the customer's account. PAYING_IN: approve at the
 * source (approvalUrl, or on the phone). SENDING: arrived, on its way on. KEPT: arrived but not sent on, so it is in
 * the account (note says why). FAILED: the source payment did not happen; nothing was taken.
 */
export type MoveStatus = 'PAYING_IN' | 'SENDING' | 'COMPLETED' | 'KEPT' | 'FAILED';

export interface Move {
  id: string;
  status: MoveStatus;
  amount: number;
  currency: string;
  accountNumber: string;
  fromRail: string;
  fromName: string;
  payer: string | null;
  toRail: string;
  toName: string;
  destination: string;
  approvalUrl: string | null;
  withdrawalId: string | null;
  providerStatus: string | null;
  note: string | null;
  createdAt: string;
}

/** Today's rate for a pair: 1 `from` = `rate` `to`. LIVE is the market feed; PEG is the official peg (feed down). */
export interface FxRate {
  from: string;
  to: string;
  rate: number;
  marketRate: number;
  source: 'LIVE' | 'PEG';
  asOf: string;
}

/** A rate fixed for a short time (QUOTED), or the conversion between two of the user's accounts (COMPLETED). */
export interface FxConversion {
  quoteId: string;
  status: 'QUOTED' | 'COMPLETED';
  fromAccountNumber: string;
  toAccountNumber: string;
  fromCurrency: string;
  toCurrency: string;
  sellAmount: number;
  buyAmount: number;
  rate: number;
  marketRate: number;
  rateSource: 'LIVE' | 'PEG';
  expiresAt: string;
  completedAt: string | null;
  fromBalance: number;
  toBalance: number;
}
