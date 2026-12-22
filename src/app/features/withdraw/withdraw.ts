import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, timer } from 'rxjs';
import { switchMap, take } from 'rxjs/operators';
import { errorText, toApiError } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { AccountDetails, Rail, Withdrawal } from '../../core/models';
import { AccountNumberPipe, MoneyPipe, formatMoney, normalizeMsisdn, parseAmount, decimalsHint } from '../../shared/format';
import { Icon } from '../../shared/icon';
import { ToastService, copyText } from '../../shared/toast';

type Step = 'details' | 'review' | 'done';

/**
 * Withdraw to a payment rail: PayPal (to a PayPal email) or a clearly labelled simulated payout. The API takes and
 * holds the money first, then sends it; if the rail cannot pay, the money comes back to the account by itself.
 */
@Component({
  selector: 'vb-withdraw',
  imports: [FormsModule, RouterLink, MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap-wd fade-in">
      <div class="page-head">
        <div>
          <h1>Withdraw</h1>
          <p class="muted">Send money from your account to PayPal or EcoCash.</p>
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
          <span class="grow">You need a transaction PIN before you can withdraw.</span>
          <a routerLink="/settings" fragment="pin" class="btn btn-sm btn-outline">Set PIN</a>
        </div>
      }

      @switch (step()) {
        @case ('details') {
          <form class="card stack" (ngSubmit)="toReview()" novalidate>
            <div class="field">
              <label for="from">From</label>
              <select id="from" class="input" name="from" [ngModel]="account()" (ngModelChange)="account.set($event)">
                @for (a of activeAccounts(); track a.accountNumber) {
                  <option [value]="a.accountNumber">{{ a.currency }} · {{ a.accountNumber | acct }} · {{ a.balance | money: a.currency }}</option>
                }
              </select>
              @if (details(); as d) {
                <span class="hint">Available {{ d.balance | money: d.currency }} · {{ d.transferLimits.remainingToday | money: d.currency }} left today</span>
              }
            </div>

            <fieldset class="field methods">
              <legend>To</legend>
              @if (!methods().length) {
                <span class="hint">No way to withdraw {{ currency() }} right now.</span>
              }
              @for (r of methods(); track r.code) {
                <label class="method" [class.on]="rail() === r.code">
                  <input type="radio" name="rail" [value]="r.code" [ngModel]="rail()" (ngModelChange)="rail.set($event)" />
                  <span class="method-icon" [class.paypal]="r.code === 'PAYPAL'" [class.ecocash]="r.code === 'ECOCASH'">{{ r.code === 'PAYPAL' ? 'P' : r.code === 'ECOCASH' ? 'EC' : '≈' }}</span>
                  <span class="grow">
                    <b>{{ r.name }}</b>
                    <span class="subtle block">{{ r.simulated ? 'No real money is sent' : r.payoutDestination === 'PHONE' ? 'To an ' + r.name + ' number' : 'To a ' + r.name + ' account email' }}</span>
                  </span>
                  @if (r.simulated) { <span class="badge badge-warning">Simulated</span> }
                </label>
              }
            </fieldset>

            @if (selectedRail(); as r) {
              <div class="field">
                <label for="dest">{{ r.payoutDestination === 'EMAIL' ? 'PayPal email' : r.payoutDestination === 'PHONE' ? r.name + ' number' : 'Where to' }}</label>
                <input id="dest" class="input" name="dest" autocomplete="off" maxlength="200"
                  [type]="r.payoutDestination === 'EMAIL' ? 'email' : r.payoutDestination === 'PHONE' ? 'tel' : 'text'"
                  [placeholder]="r.payoutDestination === 'EMAIL' ? 'name@example.com' : r.payoutDestination === 'PHONE' ? '077 123 4567' : 'e.g. EcoCash +263 77 123 4567'"
                  [ngModel]="destination()" (ngModelChange)="destination.set($event)" />
                @if (destinationProblem(); as p) { <span class="error-text">{{ p }}</span> }
              </div>
            }

            <div class="field">
              <label for="amount">Amount</label>
              <div class="amount">
                <span class="ccy">{{ currency() }}</span>
                <input id="amount" class="input input-xl num" name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"
                  [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
              </div>
              @if (amountProblem(); as p) { <span class="error-text">{{ p }}</span> }
            </div>

            <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="!canReview()">
              Continue <vb-icon name="chevron" [size]="18" />
            </button>
          </form>
        }

        @case ('review') {
          <form class="card stack" (ngSubmit)="send()" novalidate>
            <div class="summary">
              <span class="subtle">You're withdrawing</span>
              <span class="sum num">{{ amount() | money: currency() }}</span>
              <span class="muted">to <b>{{ destination().trim() }}</b></span>
            </div>
            <dl class="rows">
              <div><dt>From</dt><dd class="mono">{{ account() | acct }}</dd></div>
              <div><dt>Via</dt><dd>{{ selectedRail()?.name }}</dd></div>
              <div><dt>Fee</dt><dd>Free</dd></div>
            </dl>
            @if (selectedRail()?.simulated) {
              <div class="alert alert-warning"><vb-icon name="info" [size]="18" />
                <span class="grow">Simulated: the money leaves your account, but nothing reaches the destination.</span></div>
            }

            <div class="field">
              <label for="pin">Transaction PIN</label>
              <input id="pin" class="input pin-input mono" name="pin" type="password" inputmode="numeric" maxlength="6"
                autocomplete="off" placeholder="••••••" [ngModel]="pin()" (ngModelChange)="pin.set(digits($event))" />
            </div>

            @if (error(); as e) {
              <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span>
                @if (pinIssue()) { <a routerLink="/settings" fragment="pin">Settings</a> }
              </div>
            }

            <div class="row">
              <button type="button" class="btn btn-outline btn-lg" (click)="step.set('details')" [disabled]="busy()">Back</button>
              <button class="btn btn-primary btn-lg grow" type="submit" [disabled]="busy() || pin().length !== 6">
                @if (busy()) { <span class="spinner"></span> Sending… } @else { <vb-icon name="lock" [size]="18" /> Withdraw {{ amount() | money: currency() }} }
              </button>
            </div>
          </form>
        }

        @case ('done') {
          @if (result(); as w) {
            <div class="card receipt stack">
              @if (w.status === 'COMPLETED') {
                <div class="tick"><vb-icon name="check" [size]="34" /></div>
              } @else if (w.status === 'CREATED') {
                <div class="tick wait"><span class="spinner big"></span></div>
              } @else {
                <div class="tick bad"><vb-icon name="x" [size]="30" /></div>
              }
              <div class="summary">
                <span class="sum num">{{ w.amount | money: w.currency }}</span>
                <span class="muted">{{ headline(w) }}</span>
              </div>
              <p class="subtle">{{ explain(w) }}</p>
              <dl class="rows">
                <div><dt>To</dt><dd>{{ w.destination }}</dd></div>
                <div><dt>Via</dt><dd>{{ w.railName }}</dd></div>
                @if (w.reference) {
                  <div><dt>Reference</dt><dd class="mono">{{ w.reference }}
                    <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="copyRef(w.reference!)" aria-label="Copy reference"><vb-icon name="copy" [size]="14" /></button></dd></div>
                }
              </dl>
              <div class="row">
                @if (w.status === 'CREATED') {
                  <button class="btn btn-outline btn-lg grow" (click)="refresh()" [disabled]="busy()">Check again</button>
                } @else {
                  <button class="btn btn-outline btn-lg grow" (click)="again()">Withdraw again</button>
                }
                <a class="btn btn-primary btn-lg grow" routerLink="/">Done</a>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .wrap-wd { max-width: 560px; display: grid; gap: 22px; }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; list-style: none; padding: 0; margin: 0; counter-reset: s; }
    .steps li { counter-increment: s; font-size: .8125rem; font-weight: 600; color: var(--text-3); padding-top: 10px; border-top: 3px solid var(--surface-3); }
    .steps li::before { content: counter(s) '. '; }
    .steps li.on { color: var(--primary); border-color: var(--primary); }
    .methods { border: 0; padding: 0; margin: 0; display: grid; gap: 8px; }
    .methods legend { font-weight: 600; font-size: .875rem; margin-bottom: 6px; padding: 0; }
    .method { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1.5px solid var(--border); border-radius: 14px; cursor: pointer; }
    .method.on { border-color: var(--primary); background: var(--primary-soft, var(--surface-2)); }
    .method input { position: absolute; opacity: 0; pointer-events: none; }
    .method:has(input:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
    .method-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; font-weight: 800; background: var(--surface-3); color: var(--text-2); }
    .method-icon.paypal { background: #003087; color: #fff; font-style: italic; }
    .method-icon.ecocash { background: #0a4fa0; color: #fff; font-size: .8125rem; }
    .block { display: block; }
    .amount { position: relative; }
    .amount .ccy { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); font-weight: 700; color: var(--text-3); }
    .amount .input { padding-left: 72px; }
    .summary { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 8px 0 4px; }
    .sum { font-size: 2.5rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.1; }
    .rows { display: grid; margin: 0; border: 1px solid var(--border); border-radius: 14px; }
    .rows > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { color: var(--text-3); font-size: .875rem; }
    .rows dd { margin: 0; font-weight: 600; text-align: right; display: flex; align-items: center; gap: 4px; word-break: break-all; }
    .receipt { text-align: center; }
    .tick { align-self: center; justify-self: center; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: var(--success); color: #fff; box-shadow: 0 0 0 10px var(--success-soft); animation: pop .45s cubic-bezier(.2,1.4,.4,1) both; }
    .tick.wait { background: var(--surface-2); box-shadow: none; }
    .tick.bad { background: var(--danger, #d92d20); box-shadow: 0 0 0 10px var(--danger-soft, #fde8e7); }
    .spinner.big { width: 34px; height: 34px; border-width: 3px; }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class Withdraw {
  protected readonly auth = inject(AuthService);
  private readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);

  /** ?account=<accountNumber> preselects the account. */
  readonly accountParam = input<string>(undefined, { alias: 'account' });

  protected readonly step = signal<Step>('details');
  protected readonly account = signal('');
  protected readonly rail = signal('');
  protected readonly destination = signal('');
  protected readonly amountText = signal('');
  protected readonly pin = signal('');
  protected readonly rails = signal<Rail[]>([]);
  protected readonly details = signal<AccountDetails | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pinIssue = signal(false);
  protected readonly result = signal<Withdrawal | null>(null);

  private idempotencyKey: string | null = null;
  private keyFor = '';
  private poll: Subscription | null = null;

  protected readonly activeAccounts = computed(() => (this.bank.accounts() ?? []).filter((a) => a.status === 'ACTIVE'));
  protected readonly currency = computed(() => this.details()?.currency ?? '');
  /** Rails that can pay out this currency; real ones first. */
  protected readonly methods = computed(() =>
    this.rails()
      .filter((r) => r.canPayOut && r.currencies.includes(this.currency()))
      .sort((a, b) => Number(a.simulated) - Number(b.simulated)),
  );
  protected readonly selectedRail = computed(() => this.methods().find((r) => r.code === this.rail()) ?? null);
  protected readonly amount = computed(() => parseAmount(this.amountText(), this.currency()));
  protected readonly destinationProblem = computed(() => {
    const d = this.destination().trim();
    if (!d) return null;
    if (this.selectedRail()?.payoutDestination === 'EMAIL' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d)) return 'Enter a valid email address.';
    if (this.selectedRail()?.payoutDestination === 'PHONE' && !normalizeMsisdn(d)) return 'Enter a Zimbabwe mobile number.';
    return null;
  });
  protected readonly amountProblem = computed(() => {
    if (!this.amountText().trim()) return null;
    const a = this.amount();
    if (a === null) return decimalsHint(this.currency());
    const d = this.details();
    if (!d) return null;
    if (a < 1) return `The least you can withdraw is ${formatMoney(1, d.currency)}.`;
    if (a > d.balance) return `That's more than your available ${formatMoney(d.balance, d.currency)}.`;
    if (a > d.transferLimits.perTransferMax) return `The most at once is ${formatMoney(d.transferLimits.perTransferMax, d.currency)}.`;
    if (a > d.transferLimits.remainingToday) return `You have ${formatMoney(d.transferLimits.remainingToday, d.currency)} left today.`;
    return null;
  });
  protected readonly canReview = computed(
    () => !!this.selectedRail() && !!this.destination().trim() && !this.destinationProblem() && this.amount() !== null && !this.amountProblem(),
  );

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });
    this.bank.rails().subscribe({ next: (r) => this.rails.set(r), error: (e) => this.error.set(errorText(e)) });
    this.auth.loadProfile().subscribe({ error: () => {} });

    effect(() => {
      const accounts = this.activeAccounts();
      untracked(() => {
        if (!accounts.length || accounts.some((a) => a.accountNumber === this.account())) return;
        const wanted = accounts.find((a) => a.accountNumber === this.accountParam());
        this.account.set((wanted ?? accounts[0]).accountNumber);
      });
    });
    effect(() => {
      const n = this.account();
      if (!n) return;
      untracked(() => this.bank.account(n).subscribe({ next: (d) => this.details.set(d), error: () => {} }));
    });
    effect(() => {
      const methods = this.methods();
      untracked(() => {
        if (!methods.some((m) => m.code === this.rail())) this.rail.set(methods[0]?.code ?? '');
      });
    });
    inject(DestroyRef).onDestroy(() => this.poll?.unsubscribe());
  }

  protected digits(v: string): string {
    return (v ?? '').replace(/\D/g, '');
  }

  protected toReview(): void {
    if (!this.canReview()) return;
    const fingerprint = `${this.account()}|${this.rail()}|${this.amount()}|${this.destination().trim()}`;
    if (fingerprint !== this.keyFor || !this.idempotencyKey) {
      this.idempotencyKey = crypto.randomUUID();
      this.keyFor = fingerprint;
    }
    this.pin.set('');
    this.error.set(null);
    this.step.set('review');
  }

  protected send(): void {
    const amount = this.amount();
    if (amount === null || !this.idempotencyKey) return;
    this.busy.set(true);
    this.error.set(null);
    this.pinIssue.set(false);
    this.bank
      .withdraw(
        { accountNumber: this.account(), amount, rail: this.rail(), destination: this.destination().trim(), pin: this.pin() },
        this.idempotencyKey,
      )
      .subscribe({
        next: (w) => {
          this.busy.set(false);
          this.show(w);
        },
        error: (err) => {
          this.busy.set(false);
          const e = toApiError(err);
          this.pin.set('');
          this.pinIssue.set(['PIN_LOCKED', 'PIN_NOT_SET'].includes(e.code));
          this.error.set(errorText(e));
        },
      });
  }

  private show(w: Withdrawal): void {
    this.result.set(w);
    this.step.set('done');
    this.idempotencyKey = null;
    this.keyFor = '';
    this.bank.loadAccounts().subscribe({ error: () => {} });
    this.poll?.unsubscribe();
    if (w.status === 'CREATED') {
      // Ask the rail a few times; PayPal usually decides within seconds.
      this.poll = timer(4000, 4000)
        .pipe(take(10), switchMap(() => this.bank.refreshWithdrawal(w.id)))
        .subscribe({
          next: (r) => {
            this.result.set(r);
            if (r.status !== 'CREATED') {
              this.poll?.unsubscribe();
              this.bank.loadAccounts().subscribe({ error: () => {} });
            }
          },
          error: () => {},
        });
    }
  }

  protected refresh(): void {
    const w = this.result();
    if (!w) return;
    this.busy.set(true);
    this.bank.refreshWithdrawal(w.id).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.result.set(r);
      },
      error: () => this.busy.set(false),
    });
  }

  protected headline(w: Withdrawal): string {
    if (w.status === 'COMPLETED') return `sent to ${w.destination}`;
    if (w.status === 'CREATED') return w.providerStatus === 'UNCLAIMED' ? 'sent, waiting to be accepted' : 'on its way';
    return 'returned to your account';
  }

  protected explain(w: Withdrawal): string {
    if (w.status === 'COMPLETED') return w.simulated ? 'Simulated: no real money was sent.' : `${w.railName} has paid it.`;
    if (w.status === 'CREATED') {
      return w.providerStatus === 'UNCLAIMED'
        ? `${w.destination} has no ${w.railName} account yet. If it isn't claimed within 30 days, the money comes back to you.`
        : `The money is held while ${w.railName} sends it. This page updates by itself.`;
    }
    return w.failureReason ? `${w.failureReason}. The money is back in your account.` : 'The money is back in your account.';
  }

  protected again(): void {
    this.amountText.set('');
    this.result.set(null);
    this.step.set('details');
  }

  protected copyRef(ref: string): void {
    void copyText(this.toast, ref, 'Reference copied');
  }
}
