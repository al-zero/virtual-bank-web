import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import {
  API,
  Account,
  AccountDetails,
  FxConversion,
  FxRate,
  Rail,
  RailAccount,
  Recipient,
  SecurityEvent,
  TopUp,
  Withdrawal,
  TransactionPage,
  TransferRequest,
  TransferResult,
  Move,
} from './models';

@Injectable({ providedIn: 'root' })
export class BankService {
  private readonly http = inject(HttpClient);

  /** Last loaded list of the user's accounts, shared by the dashboard, sidebar and send flow. */
  private readonly _accounts = signal<Account[] | null>(null);
  readonly accounts = this._accounts.asReadonly();

  loadAccounts(): Observable<Account[]> {
    return this.http.get<Account[]>(`${API}/accounts`).pipe(tap((a) => this._accounts.set(a)));
  }

  openAccount(currency: string): Observable<Account> {
    return this.http.post<Account>(`${API}/accounts`, { currency }).pipe(
      tap((a) => this._accounts.update((list) => [...(list ?? []), a])),
    );
  }

  account(accountNumber: string): Observable<AccountDetails> {
    return this.http.get<AccountDetails>(`${API}/accounts/${encodeURIComponent(accountNumber)}`);
  }

  transactions(accountNumber: string, page = 0, size = 20): Observable<TransactionPage> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<TransactionPage>(`${API}/accounts/${encodeURIComponent(accountNumber)}/transactions`, { params });
  }

  lookup(accountNumber: string): Observable<Recipient> {
    return this.http.get<Recipient>(`${API}/accounts/lookup/${encodeURIComponent(accountNumber)}`);
  }

  /** The same idempotency key must be reused when retrying the same transfer. */
  transfer(body: TransferRequest, idempotencyKey: string): Observable<TransferResult> {
    return this.http.post<TransferResult>(`${API}/transfers`, body, {
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
    });
  }

  /** The money is taken and held at once; reuse the key when retrying so it is never sent twice. */
  withdraw(
    body: { accountNumber: string; amount: number; rail: string; destination: string; pin: string },
    idempotencyKey: string,
  ): Observable<Withdrawal> {
    return this.http.post<Withdrawal>(`${API}/withdrawals`, body, { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) });
  }

  /** Asks the rail for news on a withdrawal that is still being sent. */
  refreshWithdrawal(id: string): Observable<Withdrawal> {
    return this.http.post<Withdrawal>(`${API}/withdrawals/${encodeURIComponent(id)}/refresh`, {});
  }

  /** Moves money from one rail to another in one step. Reuse the key when retrying. */
  startMove(
    body: { accountNumber: string; amount: number; fromRail: string; payer?: string; toRail: string; destination: string; pin: string },
    idempotencyKey: string,
  ): Observable<Move> {
    return this.http.post<Move>(`${API}/moves`, { ...body, client: 'WEB' }, { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) });
  }

  /** Checks the source payment and moves it along. Safe to repeat. */
  refreshMove(id: string): Observable<Move> {
    return this.http.post<Move>(`${API}/moves/${encodeURIComponent(id)}/refresh`, {});
  }

  /** Operators only. */
  railAccount(rail: string, days = 30): Observable<RailAccount> {
    const params = new HttpParams().set('days', days);
    return this.http.get<RailAccount>(`${API}/admin/rails/${encodeURIComponent(rail)}/account`, { params });
  }

  rails(): Observable<Rail[]> {
    return this.http.get<Rail[]>(`${API}/rails`);
  }

  /** Reuse the same key when retrying, so a retry returns the first top-up instead of starting another. */
  startTopUp(
    body: { accountNumber: string; amount: number; rail: string; client?: 'WEB' | 'MOBILE'; payer?: string },
    idempotencyKey: string,
  ): Observable<TopUp> {
    return this.http.post<TopUp>(`${API}/topups`, body, { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) });
  }

  topUp(id: string): Observable<TopUp> {
    return this.http.get<TopUp>(`${API}/topups/${encodeURIComponent(id)}`);
  }

  /** Finishes an approved top-up; safe to repeat. Returns the current state. */
  captureTopUp(id: string): Observable<TopUp> {
    return this.http.post<TopUp>(`${API}/topups/${encodeURIComponent(id)}/capture`, {});
  }

  /** Today's conversion rate, for display. A quote fixes the rate used. */
  fxRate(from: string, to: string): Observable<FxRate> {
    return this.http.get<FxRate>(`${API}/fx/rates`, { params: new HttpParams().set('from', from).set('to', to) });
  }

  /** Fixes a rate for converting `amount` between two of the user's accounts. Nothing moves yet. */
  fxQuote(body: { fromAccountNumber: string; toAccountNumber: string; amount: number }): Observable<FxConversion> {
    return this.http.post<FxConversion>(`${API}/fx/quotes`, body);
  }

  /** Converts at a quoted rate. Sending the same quote again returns the same conversion. */
  fxConvert(quoteId: string, pin: string): Observable<FxConversion> {
    return this.http.post<FxConversion>(`${API}/fx/conversions`, { quoteId, pin });
  }

  setPin(password: string, pin: string) {
    return this.http.put<{ message: string }>(`${API}/me/pin`, { password, pin });
  }

  securityEvents(): Observable<SecurityEvent[]> {
    return this.http.get<SecurityEvent[]>(`${API}/me/security-events`);
  }

  /** Local development only; the API needs DEV_TOOLS_ENABLED=true. */
  devFund(accountNumber: string, amount: number) {
    return this.http.post<{ reference: string; accountNumber: string; balance: number }>(`${API}/dev/fund`, {
      accountNumber,
      amount,
    });
  }

  clear(): void {
    this._accounts.set(null);
  }
}
