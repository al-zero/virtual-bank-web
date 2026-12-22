import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { errorText, toApiError } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { FxConversion, FxRate } from '../../core/models';
import { AccountNumberPipe, MoneyPipe, formatMoney, parseAmount, decimalsHint, convertAmount, formatRate } from '../../shared/format';
import { Icon } from '../../shared/icon';

type Step = 'details' | 'review' | 'done';

/**
 * Converts money between two of the user's own accounts in different currencies (e.g. AED to USD) at the
 * international mid-market rate. Review fixes the rate for a short time; the PIN then converts.
 */
@Component({
  selector: 'vb-convert',
  imports: [FormsModule, RouterLink, MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap-fx fade-in">
      <div class="page-head">
        <div>
          <h1>Convert</h1>
          <p class="muted">Move money between your currencies at the international rate, with no fee.</p>
        </div>
      </div>

      <ol class="steps" aria-label="Progress">
        <li class="on">Details</li>
        <li [class.on]="step() !== 'details'">Review</li>
        <li [class.on]="step() === 'done'">Done</li>
      </ol>

      @if (auth.user() && !auth.user()!.pinSet) {
        <div class="alert alert-warning">
          <vb-icon name="shield" [size]="18" />
          <span class="grow">You need a transaction PIN before you can convert.</span>
          <a routerLink="/settings" fragment="pin" class="btn btn-sm btn-outline">Set PIN</a>
        </div>
      }

      @if (currencies().length < 2 && activeAccounts().length) {
        <div class="card stack">
          <p>Open an account in another currency to convert between them.</p>
          <a routerLink="/accounts" class="btn btn-primary">Open an account</a>
        </div>
      } @else {
        @switch (step()) {
          @case ('details') {
            <form class="card stack" (ngSubmit)="getQuote()" novalidate>
              <div class="field">
                <label for="from">From</label>
                <select id="from" class="input" name="from" [ngModel]="from()" (ngModelChange)="from.set($event)">
                  @for (a of activeAccounts(); track a.accountNumber) {
                    <option [value]="a.accountNumber">{{ a.currency }} · {{ a.accountNumber | acct }} · {{ a.balance | money: a.currency }}</option>
                  }
                </select>
              </div>

              <div class="field">
                <label for="to">To</label>
                <select id="to" class="input" name="to" [ngModel]="to()" (ngModelChange)="to.set($event)">
                  @for (a of toAccounts(); track a.accountNumber) {
                    <option [value]="a.accountNumber">{{ a.currency }} · {{ a.accountNumber | acct }} · {{ a.balance | money: a.currency }}</option>
                  }
                </select>
              </div>

              <div class="field">
                <label for="amount">Amount</label>
                <div class="amount">
                  <span class="ccy">{{ fromAccount()?.currency }}</span>
                  <input id="amount" class="input input-xl num" name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"
                    [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
                </div>
                @if (amountProblem(); as p) {
                  <span class="error-text">{{ p }}</span>
                } @else if (rateError(); as e) {
                  <span class="error-text">{{ e }}</span>
                } @else if (rate(); as r) {
                  <span class="hint">
                    @if (estimate() !== null) { ≈ <b>{{ estimate() | money: r.to }}</b> · }
                    1 {{ r.from }} = {{ rateText(r.rate) }} {{ r.to }}
                  </span>
                } @else if (toAccount()) {
                  <span class="hint">Getting the rate…</span>
                }
              </div>

              @if (error(); as e) {
                <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span></div>
              }

              <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="!canReview() || busy()">
                @if (busy()) { <span class="spinner"></span> Getting your rate… } @else { Continue <vb-icon name="chevron" [size]="18" /> }
              </button>
            </form>
          }

          @case ('review') {
            @if (quote(); as q) {
              <form class="card stack" (ngSubmit)="convert()" novalidate>
                <div class="summary">
                  <span class="subtle">You get</span>
                  <span class="sum num">{{ q.buyAmount | money: q.toCurrency }}</span>
                  <span class="muted">for <b>{{ q.sellAmount | money: q.fromCurrency }}</b></span>
                </div>
                <dl class="rows">
                  <div><dt>From</dt><dd><span class="mono">{{ q.fromAccountNumber | acct }}</span>&nbsp;· {{ q.fromCurrency }}</dd></div>
                  <div><dt>To</dt><dd><span class="mono">{{ q.toAccountNumber | acct }}</span>&nbsp;· {{ q.toCurrency }}</dd></div>
                  <div><dt>Rate</dt><dd>1 {{ q.fromCurrency }} = {{ rateText(q.rate) }} {{ q.toCurrency }}</dd></div>
                  <div><dt>Fee</dt><dd>None, international rate</dd></div>
                </dl>
                <p class="subtle center" [class.error-text]="secondsLeft() === 0">
                  @if (secondsLeft() === 0) {
                    This rate has expired. Get a new one to continue.
                  } @else {
                    Rate held for {{ secondsLeft() }} s
                    @if (q.rateSource === 'PEG') { · official peg (live rates unavailable) }
                  }
                </p>

                @if (secondsLeft() > 0) {
                  <div class="field">
                    <label for="pin">Transaction PIN</label>
                    <input id="pin" class="input pin-input mono" name="pin" type="password" inputmode="numeric" maxlength="6"
                      autocomplete="off" placeholder="••••••" [ngModel]="pin()" (ngModelChange)="pin.set(digits($event))" />
                  </div>
                }

                @if (error(); as e) {
                  <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span>
                    @if (pinIssue()) { <a routerLink="/settings" fragment="pin">Settings</a> }
                  </div>
                }

                <div class="row">
                  <button type="button" class="btn btn-outline btn-lg" (click)="back()" [disabled]="busy()">Back</button>
                  @if (secondsLeft() === 0) {
                    <button type="button" class="btn btn-primary btn-lg grow" (click)="getQuote()" [disabled]="busy()">
                      <vb-icon name="refresh" [size]="18" /> Get a new rate
                    </button>
                  } @else {
                    <button class="btn btn-primary btn-lg grow" type="submit" [disabled]="busy() || pin().length !== 6">
                      @if (busy()) { <span class="spinner"></span> Converting… } @else { <vb-icon name="lock" [size]="18" /> Convert {{ q.sellAmount | money: q.fromCurrency }} }
                    </button>
                  }
                </div>
              </form>
            }
          }

          @case ('done') {
            @if (result(); as c) {
              <div class="card receipt stack">
                <div class="tick"><vb-icon name="check" [size]="34" /></div>
                <div class="summary">
                  <span class="sum num">{{ c.buyAmount | money: c.toCurrency }}</span>
                  <span class="muted">converted from {{ c.sellAmount | money: c.fromCurrency }}</span>
                </div>
                <dl class="rows">
                  <div><dt>Rate</dt><dd>1 {{ c.fromCurrency }} = {{ rateText(c.rate) }} {{ c.toCurrency }}</dd></div>
                  <div><dt>{{ c.fromCurrency }} balance</dt><dd>{{ c.fromBalance | money: c.fromCurrency }}</dd></div>
                  <div><dt>{{ c.toCurrency }} balance</dt><dd>{{ c.toBalance | money: c.toCurrency }}</dd></div>
                </dl>
                <div class="row">
                  <button class="btn btn-outline btn-lg grow" (click)="again()">Convert again</button>
                  <a class="btn btn-primary btn-lg grow" routerLink="/">Done</a>
                </div>
              </div>
            }
          }
        }
      }
    </div>
  `,
  styles: `
    .wrap-fx { max-width: 560px; display: grid; gap: 22px; }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; list-style: none; padding: 0; margin: 0; counter-reset: s; }
    .steps li { counter-increment: s; font-size: .8125rem; font-weight: 600; color: var(--text-3); padding-top: 10px; border-top: 3px solid var(--surface-3); }
    .steps li::before { content: counter(s) '. '; }
    .steps li.on { color: var(--primary); border-color: var(--primary); }
    .amount { position: relative; }
    .amount .ccy { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); font-weight: 700; color: var(--text-3); }
    .amount .input { padding-left: 72px; }
    .summary { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 8px 0 4px; }
    .sum { font-size: 2.5rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.1; }
    .center { text-align: center; margin: 0; }
    .rows { display: grid; margin: 0; border: 1px solid var(--border); border-radius: 14px; }
    .rows > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { color: var(--text-3); font-size: .875rem; }
    .rows dd { margin: 0; font-weight: 600; text-align: right; }
    .receipt { text-align: center; }
    .tick { align-self: center; justify-self: center; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: var(--success); color: #fff; box-shadow: 0 0 0 10px var(--success-soft); animation: pop .45s cubic-bezier(.2,1.4,.4,1) both; }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class Convert {
  protected readonly auth = inject(AuthService);
  private readonly bank = inject(BankService);

  /** ?from=<accountNumber> preselects the account to convert from. */
  readonly fromParam = input<string>(undefined, { alias: 'from' });

  protected readonly step = signal<Step>('details');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly amountText = signal('');
  protected readonly pin = signal('');
  protected readonly rate = signal<FxRate | null>(null);
  protected readonly rateError = signal<string | null>(null);
  protected readonly quote = signal<FxConversion | null>(null);
  protected readonly result = signal<FxConversion | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pinIssue = signal(false);
  private readonly now = signal(Date.now());
  private ticker: Subscription | null = null;

  protected readonly activeAccounts = computed(() => (this.bank.accounts() ?? []).filter((a) => a.status === 'ACTIVE'));
  protected readonly currencies = computed(() => [...new Set(this.activeAccounts().map((a) => a.currency))]);
  protected readonly fromAccount = computed(() => this.activeAccounts().find((a) => a.accountNumber === this.from()) ?? null);
  protected readonly toAccounts = computed(() => this.activeAccounts().filter((a) => a.currency !== this.fromAccount()?.currency));
  protected readonly toAccount = computed(() => this.toAccounts().find((a) => a.accountNumber === this.to()) ?? null);
  protected readonly amount = computed(() => parseAmount(this.amountText(), this.fromAccount()?.currency));
  protected readonly estimate = computed(() => {
    const a = this.amount();
    const r = this.rate();
    return a === null || !r ? null : convertAmount(a, r.rate, r.to);
  });
  protected readonly amountProblem = computed(() => {
    if (!this.amountText().trim()) return null;
    const a = this.amount();
    if (a === null) return decimalsHint(this.fromAccount()?.currency);
    const f = this.fromAccount();
    if (f && a > f.balance) return `That's more than your ${formatMoney(f.balance, f.currency)}.`;
    return null;
  });
  protected readonly canReview = computed(
    () => !!this.fromAccount() && !!this.toAccount() && !!this.rate() && this.amount() !== null && !this.amountProblem(),
  );
  protected readonly secondsLeft = computed(() => {
    const q = this.quote();
    if (!q) return 0;
    return Math.max(0, Math.floor((Date.parse(q.expiresAt) - this.now()) / 1000));
  });

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });
    this.auth.loadProfile().subscribe({ error: () => {} });

    // From: the requested account, else a non-USD one (converting to USD is the usual case).
    effect(() => {
      const accounts = this.activeAccounts();
      untracked(() => {
        if (!accounts.length || accounts.some((a) => a.accountNumber === this.from())) return;
        const wanted = accounts.find((a) => a.accountNumber === this.fromParam());
        this.from.set((wanted ?? accounts.find((a) => a.currency !== 'USD') ?? accounts[0]).accountNumber);
      });
    });
    // To: another currency, USD first.
    effect(() => {
      const options = this.toAccounts();
      untracked(() => {
        if (options.some((a) => a.accountNumber === this.to())) return;
        this.to.set((options.find((a) => a.currency === 'USD') ?? options[0])?.accountNumber ?? '');
      });
    });
    effect(() => {
      const f = this.fromAccount()?.currency;
      const t = this.toAccount()?.currency;
      untracked(() => {
        this.rate.set(null);
        this.rateError.set(null);
        if (!f || !t) return;
        this.bank.fxRate(f, t).subscribe({
          next: (r) => {
            if (this.fromAccount()?.currency === f && this.toAccount()?.currency === t) this.rate.set(r);
          },
          error: (e) => this.rateError.set(errorText(e)),
        });
      });
    });
    inject(DestroyRef).onDestroy(() => this.ticker?.unsubscribe());
  }

  protected digits(v: string): string {
    return (v ?? '').replace(/\D/g, '');
  }

  protected readonly rateText = formatRate;

  protected getQuote(): void {
    const amount = this.amount();
    if (amount === null || !this.fromAccount() || !this.toAccount()) return;
    this.busy.set(true);
    this.error.set(null);
    this.bank.fxQuote({ fromAccountNumber: this.from(), toAccountNumber: this.to(), amount }).subscribe({
      next: (q) => {
        this.busy.set(false);
        this.quote.set(q);
        this.pin.set('');
        this.now.set(Date.now());
        this.ticker?.unsubscribe();
        this.ticker = interval(1000).subscribe(() => this.now.set(Date.now()));
        this.step.set('review');
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorText(e));
      },
    });
  }

  protected convert(): void {
    const q = this.quote();
    if (!q) return;
    this.busy.set(true);
    this.error.set(null);
    this.pinIssue.set(false);
    this.bank.fxConvert(q.quoteId, this.pin()).subscribe({
      next: (c) => {
        this.busy.set(false);
        this.ticker?.unsubscribe();
        this.result.set(c);
        this.step.set('done');
        this.bank.loadAccounts().subscribe({ error: () => {} });
      },
      error: (err) => {
        this.busy.set(false);
        const e = toApiError(err);
        this.pin.set('');
        this.pinIssue.set(['PIN_LOCKED', 'PIN_NOT_SET'].includes(e.code));
        if (e.code === 'FX_QUOTE_EXPIRED') this.now.set(Date.parse(q.expiresAt));
        this.error.set(errorText(e));
      },
    });
  }

  protected back(): void {
    this.ticker?.unsubscribe();
    this.error.set(null);
    this.step.set('details');
  }

  protected again(): void {
    this.amountText.set('');
    this.quote.set(null);
    this.result.set(null);
    this.step.set('details');
  }
}
