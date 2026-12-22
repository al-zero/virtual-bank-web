import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, timer } from 'rxjs';
import { switchMap, take } from 'rxjs/operators';
import { errorText, toApiError } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { AccountDetails, Move, Rail } from '../../core/models';
import { AccountNumberPipe, MoneyPipe, formatMoney, formatMsisdn, normalizeMsisdn, parseAmount, decimalsHint } from '../../shared/format';
import { Icon } from '../../shared/icon';

type Step = 'details' | 'review' | 'done';

/**
 * Move money from one payment service to another in one go, e.g. PayPal to EcoCash. It passes through the customer's
 * account: the API takes it in from the source first and only then sends it on, so nothing leaves before it has
 * arrived. If it cannot be sent on, it stays in the account. A PayPal source leaves for PayPal in this tab and comes
 * back to /move?move=<id>.
 */
@Component({
  selector: 'vb-move',
  imports: [FormsModule, RouterLink, MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap-mv fade-in">
      <div class="page-head">
        <div>
          <h1>Move money</h1>
          <p class="muted">From one service to another, e.g. PayPal to EcoCash, in one step.</p>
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
          <span class="grow">You need a transaction PIN before you can move money.</span>
          <a routerLink="/settings" fragment="pin" class="btn btn-sm btn-outline">Set PIN</a>
        </div>
      }

      @switch (step()) {
        @case ('details') {
          <form class="card stack" (ngSubmit)="toReview()" novalidate>
            @if (activeAccounts().length > 1) {
              <div class="field">
                <label for="through">Currency</label>
                <select id="through" class="input" name="through" [ngModel]="account()" (ngModelChange)="account.set($event)">
                  @for (a of activeAccounts(); track a.accountNumber) {
                    <option [value]="a.accountNumber">{{ a.currency }} · through {{ a.accountNumber | acct }}</option>
                  }
                </select>
              </div>
            }

            <fieldset class="field methods">
              <legend>From</legend>
              @if (!sources().length) { <span class="hint">Nothing can send {{ currency() }} right now.</span> }
              @for (r of sources(); track r.code) {
                <label class="method" [class.on]="from() === r.code">
                  <input type="radio" name="from" [value]="r.code" [ngModel]="from()" (ngModelChange)="from.set($event)" />
                  <span class="method-icon" [class.paypal]="r.code === 'PAYPAL'" [class.ecocash]="r.code === 'ECOCASH'">{{ badge(r) }}</span>
                  <span class="grow">
                    <b>{{ r.name }}</b>
                    <span class="subtle block">{{ r.payInMethod === 'PHONE' ? 'Approve with your PIN on your phone' : 'Approve on ' + r.name }}</span>
                  </span>
                </label>
              }
            </fieldset>

            @if (fromRail()?.payInMethod === 'PHONE') {
              <div class="field">
                <label for="payer">{{ fromRail()!.name }} number to pay from</label>
                <input id="payer" class="input" name="payer" type="tel" autocomplete="tel" placeholder="077 123 4567"
                  [ngModel]="payer()" (ngModelChange)="payer.set($event)" />
                @if (payerProblem(); as p) { <span class="error-text">{{ p }}</span> }
              </div>
            }

            <div class="arrow" aria-hidden="true"><vb-icon name="down" [size]="18" /></div>

            <fieldset class="field methods">
              <legend>To</legend>
              @if (!targets().length) { <span class="hint">Nothing can receive {{ currency() }} right now.</span> }
              @for (r of targets(); track r.code) {
                <label class="method" [class.on]="to() === r.code">
                  <input type="radio" name="to" [value]="r.code" [ngModel]="to()" (ngModelChange)="to.set($event)" />
                  <span class="method-icon" [class.paypal]="r.code === 'PAYPAL'" [class.ecocash]="r.code === 'ECOCASH'">{{ badge(r) }}</span>
                  <span class="grow">
                    <b>{{ r.name }}</b>
                    <span class="subtle block">{{ r.simulated ? 'No real money is sent' : r.payoutDestination === 'PHONE' ? 'To a ' + r.name + ' number' : 'To a ' + r.name + ' account email' }}</span>
                  </span>
                  @if (r.simulated) { <span class="badge badge-warning">Simulated</span> }
                </label>
              }
            </fieldset>

            @if (toRail(); as r) {
              <div class="field">
                <label for="dest">{{ r.payoutDestination === 'EMAIL' ? r.name + ' email' : r.payoutDestination === 'PHONE' ? r.name + ' number' : 'Where to' }}</label>
                <input id="dest" class="input" name="dest" autocomplete="off" maxlength="200"
                  [type]="r.payoutDestination === 'EMAIL' ? 'email' : r.payoutDestination === 'PHONE' ? 'tel' : 'text'"
                  [placeholder]="r.payoutDestination === 'EMAIL' ? 'name@example.com' : r.payoutDestination === 'PHONE' ? '077 123 4567' : 'A note for the simulated payout'"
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

            @if (error(); as e) {
              <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span></div>
            }

            <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="!canReview()">
              Continue <vb-icon name="chevron" [size]="18" />
            </button>
          </form>
        }

        @case ('review') {
          <form class="card stack" (ngSubmit)="send()" novalidate>
            <div class="summary">
              <span class="subtle">You're moving</span>
              <span class="sum num">{{ amount() | money: currency() }}</span>
              <span class="route"><b>{{ fromRail()?.name }}</b> <vb-icon name="chevron" [size]="16" /> <b>{{ toRail()?.name }}</b></span>
            </div>
            <dl class="rows">
              <div><dt>From</dt><dd>{{ fromRail()?.name }}@if (fromRail()?.payInMethod === 'PHONE') { · {{ msisdn(payer()) }} }</dd></div>
              <div><dt>To</dt><dd>{{ toRail()?.name }} · {{ toRail()?.payoutDestination === 'PHONE' ? msisdn(destination()) : destination().trim() }}</dd></div>
              <div><dt>Through</dt><dd class="mono">{{ account() | acct }}</dd></div>
              <div><dt>Fee</dt><dd>Free</dd></div>
            </dl>
            <p class="subtle">It comes into your account from {{ fromRail()?.name }} first, then goes straight on to {{ toRail()?.name }}.
              If it can't be sent on, it stays in your account.</p>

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
                @if (busy()) { <span class="spinner"></span> Starting… } @else { <vb-icon name="lock" [size]="18" /> Move {{ amount() | money: currency() }} }
              </button>
            </div>
          </form>
        }

        @case ('done') {
          @if (move(); as m) {
            <div class="card receipt stack">
              @switch (m.status) {
                @case ('COMPLETED') { <div class="tick"><vb-icon name="check" [size]="34" /></div> }
                @case ('KEPT') { <div class="tick kept"><vb-icon name="wallet" [size]="30" /></div> }
                @case ('FAILED') { <div class="tick bad"><vb-icon name="x" [size]="30" /></div> }
                @default { <div class="tick wait"><span class="spinner big"></span></div> }
              }
              <div class="summary">
                <span class="sum num">{{ m.amount | money: m.currency }}</span>
                <span class="muted">{{ headline(m) }}</span>
              </div>
              <p class="subtle">{{ explain(m) }}</p>
              <dl class="rows">
                <div><dt>From</dt><dd>{{ m.fromName }}@if (m.payer) { · {{ msisdn(m.payer) }} }</dd></div>
                <div><dt>To</dt><dd>{{ m.toName }} · {{ m.toRail === 'ECOCASH' ? msisdn(m.destination) : m.destination }}</dd></div>
              </dl>
              <div class="row">
                @if (m.status === 'PAYING_IN' && m.approvalUrl) {
                  <a class="btn btn-outline btn-lg grow" [href]="m.approvalUrl">Open {{ m.fromName }}</a>
                }
                @if (m.status === 'PAYING_IN' || m.status === 'SENDING') {
                  <button class="btn btn-outline btn-lg grow" (click)="refresh()" [disabled]="busy()">Check again</button>
                } @else {
                  <button class="btn btn-outline btn-lg grow" (click)="again()">Move again</button>
                }
                <a class="btn btn-primary btn-lg grow" routerLink="/">Done</a>
              </div>
            </div>
          } @else {
            <div class="card receipt"><span class="spinner big"></span></div>
          }
        }
      }
    </div>
  `,
  styles: `
    .wrap-mv { max-width: 560px; display: grid; gap: 22px; }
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
    .method-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; font-weight: 800; background: var(--surface-3); color: var(--text-2); flex: none; }
    .method-icon.paypal { background: #003087; color: #fff; font-style: italic; }
    .method-icon.ecocash { background: #0a4fa0; color: #fff; font-size: .8125rem; }
    .arrow { justify-self: center; color: var(--text-3); }
    .block { display: block; }
    .amount { position: relative; }
    .amount .ccy { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); font-weight: 700; color: var(--text-3); }
    .amount .input { padding-left: 72px; }
    .summary { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 8px 0 4px; }
    .sum { font-size: 2.5rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.1; }
    .route { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); }
    .rows { display: grid; margin: 0; border: 1px solid var(--border); border-radius: 14px; }
    .rows > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { color: var(--text-3); font-size: .875rem; }
    .rows dd { margin: 0; font-weight: 600; text-align: right; word-break: break-all; }
    .receipt { text-align: center; justify-items: center; }
    .tick { align-self: center; justify-self: center; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: var(--success); color: #fff; box-shadow: 0 0 0 10px var(--success-soft); animation: pop .45s cubic-bezier(.2,1.4,.4,1) both; }
    .tick.wait { background: var(--surface-2); box-shadow: none; animation: none; }
    .tick.kept { background: var(--primary); box-shadow: 0 0 0 10px var(--primary-soft); }
    .tick.bad { background: var(--danger, #d92d20); box-shadow: 0 0 0 10px var(--danger-soft, #fde8e7); }
    .spinner.big { width: 34px; height: 34px; border-width: 3px; }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class MoveMoney {
  protected readonly auth = inject(AuthService);
  private readonly bank = inject(BankService);

  /** ?move=<id>: back from the provider; show how that move is going. */
  readonly moveParam = input<string>(undefined, { alias: 'move' });

  protected readonly step = signal<Step>('details');
  protected readonly account = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly payer = signal('');
  protected readonly destination = signal('');
  protected readonly amountText = signal('');
  protected readonly pin = signal('');
  protected readonly rails = signal<Rail[]>([]);
  protected readonly details = signal<AccountDetails | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pinIssue = signal(false);
  protected readonly move = signal<Move | null>(null);

  private idempotencyKey: string | null = null;
  private keyFor = '';
  private poll: Subscription | null = null;

  protected readonly activeAccounts = computed(() => (this.bank.accounts() ?? []).filter((a) => a.status === 'ACTIVE'));
  protected readonly currency = computed(() => this.details()?.currency ?? '');
  /** A move needs real money coming in, so simulated sources are left out. */
  protected readonly sources = computed(() =>
    this.rails().filter((r) => r.canPayIn && !r.simulated && r.currencies.includes(this.currency())),
  );
  protected readonly targets = computed(() =>
    this.rails()
      .filter((r) => r.canPayOut && r.code !== this.from() && r.currencies.includes(this.currency()))
      .sort((a, b) => Number(a.simulated) - Number(b.simulated)),
  );
  protected readonly fromRail = computed(() => this.sources().find((r) => r.code === this.from()) ?? null);
  protected readonly toRail = computed(() => this.targets().find((r) => r.code === this.to()) ?? null);
  protected readonly amount = computed(() => parseAmount(this.amountText(), this.currency()));
  protected readonly payerProblem = computed(() => {
    const p = this.payer().trim();
    return p && !normalizeMsisdn(p) ? 'Enter a Zimbabwe mobile number.' : null;
  });
  protected readonly destinationProblem = computed(() => {
    const d = this.destination().trim();
    const r = this.toRail();
    if (!d || !r) return null;
    if (r.payoutDestination === 'EMAIL' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d)) return 'Enter a valid email address.';
    if (r.payoutDestination === 'PHONE' && !normalizeMsisdn(d)) return 'Enter a Zimbabwe mobile number.';
    return null;
  });
  protected readonly amountProblem = computed(() => {
    if (!this.amountText().trim()) return null;
    const a = this.amount();
    if (a === null) return decimalsHint(this.currency());
    const d = this.details();
    if (!d) return null;
    if (a < 1) return `The least you can move is ${formatMoney(1, d.currency)}.`;
    if (a > d.transferLimits.perTransferMax) return `The most at once is ${formatMoney(d.transferLimits.perTransferMax, d.currency)}.`;
    if (a > d.transferLimits.remainingToday) return `You have ${formatMoney(d.transferLimits.remainingToday, d.currency)} left today.`;
    return null;
  });
  protected readonly canReview = computed(() => {
    const from = this.fromRail();
    if (!from || !this.toRail() || this.amount() === null || this.amountProblem()) return false;
    if (!this.destination().trim() || this.destinationProblem()) return false;
    return from.payInMethod !== 'PHONE' || (!!this.payer().trim() && !this.payerProblem());
  });

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });
    this.bank.rails().subscribe({ next: (r) => this.rails.set(r), error: (e) => this.error.set(errorText(e)) });
    this.auth.loadProfile().subscribe({ error: () => {} });

    effect(() => {
      const mobile = this.auth.user()?.mobile;
      untracked(() => {
        if (mobile && !this.payer()) this.payer.set(mobile);
      });
    });
    effect(() => {
      const id = this.moveParam();
      if (id) untracked(() => this.resume(id));
    });
    effect(() => {
      const accounts = this.activeAccounts();
      untracked(() => {
        if (!accounts.length || accounts.some((a) => a.accountNumber === this.account())) return;
        this.account.set((accounts.find((a) => a.currency === 'USD') ?? accounts[0]).accountNumber);
      });
    });
    effect(() => {
      const n = this.account();
      if (!n) return;
      untracked(() => this.bank.account(n).subscribe({ next: (d) => this.details.set(d), error: () => {} }));
    });
    effect(() => {
      const sources = this.sources();
      untracked(() => {
        if (!sources.some((r) => r.code === this.from())) this.from.set(sources[0]?.code ?? '');
      });
    });
    effect(() => {
      const targets = this.targets();
      untracked(() => {
        if (!targets.some((r) => r.code === this.to())) this.to.set(targets[0]?.code ?? '');
      });
    });
    inject(DestroyRef).onDestroy(() => this.poll?.unsubscribe());
  }

  protected badge(r: Rail): string {
    return r.code === 'PAYPAL' ? 'P' : r.code === 'ECOCASH' ? 'EC' : '≈';
  }

  protected msisdn(v: string | null): string {
    const n = normalizeMsisdn(v ?? '');
    return n ? formatMsisdn(n) : (v ?? '');
  }

  protected digits(v: string): string {
    return (v ?? '').replace(/\D/g, '');
  }

  protected toReview(): void {
    if (!this.canReview()) return;
    const fingerprint = [this.account(), this.from(), this.payer().trim(), this.to(), this.destination().trim(), this.amount()].join('|');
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
    const from = this.fromRail();
    if (amount === null || !from || !this.idempotencyKey) return;
    this.busy.set(true);
    this.error.set(null);
    this.pinIssue.set(false);
    this.bank
      .startMove(
        {
          accountNumber: this.account(),
          amount,
          fromRail: from.code,
          payer: from.payInMethod === 'PHONE' ? this.payer().trim() : undefined,
          toRail: this.to(),
          destination: this.destination().trim(),
          pin: this.pin(),
        },
        this.idempotencyKey,
      )
      .subscribe({
        next: (m) => {
          if (m.status === 'PAYING_IN' && m.approvalUrl) {
            // Leave for the provider in this tab; it sends the user back to /move?move=<id>.
            return this.redirect(m.approvalUrl);
          }
          this.busy.set(false);
          this.show(m);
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

  private resume(id: string): void {
    this.step.set('done');
    this.bank.refreshMove(id).subscribe({
      next: (m) => this.show(m),
      error: (e) => {
        this.step.set('details');
        this.error.set(errorText(e));
      },
    });
  }

  private show(m: Move): void {
    this.move.set(m);
    this.step.set('done');
    this.idempotencyKey = null;
    this.keyFor = '';
    this.bank.loadAccounts().subscribe({ error: () => {} });
    this.poll?.unsubscribe();
    if (m.status === 'PAYING_IN' || m.status === 'SENDING') {
      // A phone approval or an onward payout: ask every few seconds until it settles.
      this.poll = timer(3000, 3000)
        .pipe(take(40), switchMap(() => this.bank.refreshMove(m.id)))
        .subscribe({
          next: (r) => {
            this.move.set(r);
            if (r.status !== 'PAYING_IN' && r.status !== 'SENDING') {
              this.poll?.unsubscribe();
              this.bank.loadAccounts().subscribe({ error: () => {} });
            }
          },
          error: () => {},
        });
    }
  }

  protected refresh(): void {
    const m = this.move();
    if (!m) return;
    this.busy.set(true);
    this.bank.refreshMove(m.id).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.move.set(r);
      },
      error: () => this.busy.set(false),
    });
  }

  protected headline(m: Move): string {
    switch (m.status) {
      case 'PAYING_IN':
        return m.approvalUrl ? `waiting for ${m.fromName}` : 'approve on your phone';
      case 'SENDING':
        return `on its way to ${m.toName}`;
      case 'COMPLETED':
        return `moved from ${m.fromName} to ${m.toName}`;
      case 'KEPT':
        return 'kept in your account';
      default:
        return "didn't go through";
    }
  }

  protected explain(m: Move): string {
    switch (m.status) {
      case 'PAYING_IN':
        return m.approvalUrl
          ? `Finish paying on ${m.fromName}, then come back here.`
          : `Enter your ${m.fromName} PIN on ${this.msisdn(m.payer)} when asked. This page updates by itself.`;
      case 'SENDING':
        return `It arrived from ${m.fromName}; ${m.toName} is sending it. This page updates by itself.`;
      case 'COMPLETED':
        return m.toRail === 'SIMULATED' ? 'Simulated: nothing reached the destination.' : `${m.toName} has paid it.`;
      case 'KEPT':
        return `It arrived but ${m.toName} couldn't take it${m.note ? ': ' + m.note : ''}. You can withdraw it later.`;
      default:
        return `Nothing was taken. ${m.note ?? ''}`.trim();
    }
  }

  protected again(): void {
    this.poll?.unsubscribe();
    if (this.moveParam()) history.replaceState(history.state, '', location.pathname);
    this.amountText.set('');
    this.move.set(null);
    this.error.set(null);
    this.step.set('details');
  }

  /** Separate so tests can replace it. */
  protected redirect(url: string): void {
    window.location.assign(url);
  }
}
