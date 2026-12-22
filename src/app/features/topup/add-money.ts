import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, timer } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { errorText } from '../../core/api-error';
import { BankService } from '../../core/bank.service';
import { Rail, TopUp } from '../../core/models';
import { AccountNumberPipe, MoneyPipe, formatMsisdn, normalizeMsisdn, parseAmount, decimalsHint, quickAmounts } from '../../shared/format';
import { AuthService } from '../../core/auth.service';
import { Icon } from '../../shared/icon';
import { ToastService, copyText } from '../../shared/toast';

type Step = 'details' | 'waiting' | 'done';

/**
 * Add money from a payment rail (PayPal first). The browser goes to the provider in this tab; afterwards the API
 * captures the payment and sends the user back here with ?topup=<id>, and this page shows the result. The API credits
 * the account only after the provider has actually taken the money.
 */
@Component({
  selector: 'vb-add-money',
  imports: [FormsModule, RouterLink, MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap-add fade-in">
      <div class="page-head">
        <div>
          <h1>Add money</h1>
          <p class="muted">Top up from a card or wallet. You'll come straight back here after paying.</p>
        </div>
      </div>

      <ol class="steps" aria-label="Progress">
        <li class="on">Details</li>
        <li [class.on]="step() !== 'details'">Pay</li>
        <li [class.on]="step() === 'done'">Done</li>
      </ol>

      @switch (step()) {
        @case ('details') {
          <form class="card stack" (ngSubmit)="start()" novalidate>
            <div class="field">
              <label for="to">To</label>
              <select id="to" class="input" name="to" [ngModel]="account()" (ngModelChange)="account.set($event)">
                @for (a of activeAccounts(); track a.accountNumber) {
                  <option [value]="a.accountNumber">{{ a.currency }} · {{ a.accountNumber | acct }} · {{ a.balance | money: a.currency }}</option>
                }
              </select>
            </div>

            <fieldset class="field methods">
              <legend>Pay with</legend>
              @if (railsLoading()) {
                <span class="hint row"><span class="spinner"></span> Loading payment methods…</span>
              } @else if (railsError(); as e) {
                <span class="error-text">{{ e }}</span>
              } @else if (!methods().length) {
                <div class="alert alert-warning"><vb-icon name="info" [size]="18" />
                  <span class="grow">No payment method takes {{ currency() }} right now. You can add another currency and convert it.</span></div>
              } @else {
                @for (r of methods(); track r.code) {
                  <label class="method" [class.on]="rail() === r.code">
                    <input type="radio" name="rail" [value]="r.code" [ngModel]="rail()" (ngModelChange)="rail.set($event)" />
                    <span class="method-icon" [class.paypal]="r.code === 'PAYPAL'" [class.ecocash]="r.code === 'ECOCASH'" [class.ziina]="r.code === 'ZIINA'" [class.stripe]="r.code === 'STRIPE'">{{ r.code === 'PAYPAL' ? 'P' : r.code === 'ECOCASH' ? 'EC' : r.code === 'ZIINA' ? 'Z' : r.code === 'STRIPE' ? 'S' : '★' }}</span>
                    <span class="grow">
                      <b>{{ r.code === 'STRIPE' ? 'Card (Stripe)' : r.name }}</b>
                      <span class="subtle block">{{ r.simulated ? 'Development only · no real money' : r.payInMethod === 'PHONE' ? 'Approve with your PIN on your phone' : 'Pay on ' + r.name + ', then come back' }}</span>
                    </span>
                    @if (r.simulated) { <span class="badge badge-warning">Test</span> }
                  </label>
                }
              }
            </fieldset>

            @if (onPhone()) {
              <div class="field">
                <label for="payer">{{ selectedRail()?.name }} number</label>
                <input id="payer" class="input" name="payer" type="tel" autocomplete="tel" placeholder="077 123 4567"
                  [ngModel]="payer()" (ngModelChange)="payer.set($event)" />
                @if (payer().trim() && !payerNumber()) { <span class="error-text">Enter a Zimbabwe mobile number.</span> }
              </div>
            }

            <div class="field">
              <label for="amount">Amount</label>
              <div class="amount">
                <span class="ccy">{{ currency() }}</span>
                <input id="amount" class="input input-xl num" name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"
                  [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
              </div>
              <div class="chips">
                @for (q of quick(); track q) {
                  <button type="button" class="chip" (click)="amountText.set(q.toString())">{{ q }}</button>
                }
              </div>
              @if (amountProblem(); as p) { <span class="error-text">{{ p }}</span> }
            </div>

            @if (error(); as e) {
              <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span></div>
            }

            <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="!canStart() || busy()">
              @if (busy()) { <span class="spinner"></span> {{ selectedRail()?.simulated ? 'Adding…' : onPhone() ? 'Sending to your phone…' : 'Opening ' + selectedRail()?.name + '…' }} }
              @else if (onPhone()) { Pay with {{ selectedRail()?.name }} }
              @else { Continue{{ selectedRail()?.simulated ? '' : ' to ' + (selectedRail()?.name ?? 'pay') }} <vb-icon name="chevron" [size]="18" /> }
            </button>
          </form>
        }

        @case ('waiting') {
          @if (topUp(); as t) {
            <div class="card stack center">
              <div class="pulse"><span class="spinner big"></span></div>
              <div class="summary">
                <span class="sum num">{{ t.amount | money: t.currency }}</span>
                @if (phoneWait(); as n) {
                  <span class="muted">Approve it on your phone: enter your {{ t.railName }} PIN on <b>{{ n }}</b> when it asks.</span>
                } @else {
                  <span class="muted">Waiting for {{ t.railName }} to confirm.</span>
                }
              </div>
              <p class="subtle">This page updates by itself.</p>
              @if (error(); as e) {
                <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span></div>
              }
              <div class="row">
                @if (t.approvalUrl) {
                  <a class="btn btn-outline btn-lg grow" [href]="t.approvalUrl">Go to {{ t.railName }}</a>
                }
                <button class="btn btn-primary btn-lg grow" (click)="check()" [disabled]="busy()">
                  @if (busy()) { <span class="spinner"></span> } Check again
                </button>
              </div>
              <button class="btn btn-ghost" (click)="reset()">Cancel</button>
            </div>
          }
        }

        @case ('done') {
          @if (topUp(); as t) {
            @if (t.status === 'COMPLETED') {
              <div class="card receipt stack">
                <div class="tick"><vb-icon name="check" [size]="34" /></div>
                <div class="summary">
                  <span class="sum num">{{ t.amount | money: t.currency }}</span>
                  <span class="muted">added from <b>{{ t.railName }}</b></span>
                </div>
                <dl class="rows">
                  <div><dt>Reference</dt><dd class="mono">{{ t.reference }}
                    <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="copyRef(t.reference!)" aria-label="Copy reference"><vb-icon name="copy" [size]="14" /></button></dd></div>
                  <div><dt>To</dt><dd class="mono">{{ t.accountNumber | acct }}</dd></div>
                  <div><dt>Fee</dt><dd>Free</dd></div>
                </dl>
                <div class="row">
                  <button class="btn btn-outline btn-lg grow" (click)="reset()">Add more</button>
                  <a class="btn btn-primary btn-lg grow" routerLink="/">Done</a>
                </div>
              </div>
            } @else {
              <div class="card stack center">
                <div class="tick bad"><vb-icon name="x" [size]="30" /></div>
                <div class="summary">
                  <span class="sum-sm">{{ t.status === 'CANCELLED' ? 'Top-up cancelled' : 'Top-up failed' }}</span>
                  <span class="muted">{{ t.failureReason ?? 'No money was taken.' }}</span>
                </div>
                <button class="btn btn-primary btn-lg" (click)="reset()">Try again</button>
              </div>
            }
          }
        }
      }
    </div>
  `,
  styles: `
    .wrap-add { max-width: 560px; display: grid; gap: 22px; }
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
    .method-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; font-weight: 800;
      background: var(--surface-3); color: var(--text-2); }
    .method-icon.paypal { background: #003087; color: #fff; font-style: italic; }
    .method-icon.ecocash { background: #0a4fa0; color: #fff; font-size: .8125rem; }
    .method-icon.ziina { background: #5b3fd9; color: #fff; }
    .method-icon.stripe { background: #635bff; color: #fff; }
    .block { display: block; }
    .amount { position: relative; }
    .amount .ccy { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); font-weight: 700; color: var(--text-3); }
    .amount .input { padding-left: 72px; }
    .chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .chip { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; padding: 6px 14px;
      font-weight: 600; cursor: pointer; }
    .chip:hover { border-color: var(--primary); }
    .center { text-align: center; justify-items: center; align-items: center; }
    .summary { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 8px 0 4px; }
    .sum { font-size: 2.5rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.1; }
    .sum-sm { font-size: 1.5rem; font-weight: 800; }
    .spinner.big { width: 34px; height: 34px; border-width: 3px; }
    .pulse { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; background: var(--surface-2); }
    .rows { display: grid; margin: 0; border: 1px solid var(--border); border-radius: 14px; width: 100%; }
    .rows > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { color: var(--text-3); font-size: .875rem; }
    .rows dd { margin: 0; font-weight: 600; text-align: right; display: flex; align-items: center; gap: 4px; }
    .receipt { text-align: center; }
    .tick {
      align-self: center; justify-self: center; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: var(--success); color: #fff; box-shadow: 0 0 0 10px var(--success-soft); animation: pop .45s cubic-bezier(.2,1.4,.4,1) both;
    }
    .tick.bad { background: var(--danger, #d92d20); box-shadow: 0 0 0 10px var(--danger-soft, #fde8e7); }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class AddMoney {
  private readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);

  /** ?account=<accountNumber> preselects the account to top up. */
  readonly accountParam = input<string>(undefined, { alias: 'account' });
  /** ?topup=<id>: back from the provider; show how it went. */
  readonly topUpParam = input<string>(undefined, { alias: 'topup' });

  protected readonly quick = computed(() => quickAmounts(this.currency()));
  protected readonly step = signal<Step>('details');
  protected readonly account = signal('');
  protected readonly rail = signal('');
  protected readonly amountText = signal('');
  protected readonly rails = signal<Rail[]>([]);
  protected readonly railsLoading = signal(true);
  protected readonly railsError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly topUp = signal<TopUp | null>(null);

  private idempotencyKey: string | null = null;
  private keyFor = '';
  private poll: Subscription | null = null;

  protected readonly activeAccounts = computed(() => (this.bank.accounts() ?? []).filter((a) => a.status === 'ACTIVE'));
  protected readonly currency = computed(
    () => this.activeAccounts().find((a) => a.accountNumber === this.account())?.currency ?? '',
  );
  /** Rails that can take money in, in the chosen account's currency. Real ones first. */
  protected readonly methods = computed(() =>
    this.rails().filter((r) => r.canPayIn && r.currencies.includes(this.currency())),
  );
  protected readonly selectedRail = computed(() => this.methods().find((r) => r.code === this.rail()) ?? null);
  protected readonly amount = computed(() => parseAmount(this.amountText(), this.currency()));
  protected readonly amountProblem = computed(() => {
    if (!this.amountText().trim()) return null;
    const a = this.amount();
    if (a === null) return decimalsHint(this.currency());
    if (a < 1) return `The least you can add is 1.00 ${this.currency()}.`;
    return null;
  });
  /** Phone rails (EcoCash): the customer approves with a PIN on their phone; we need their number. */
  protected readonly onPhone = computed(() => this.selectedRail()?.payInMethod === 'PHONE');
  protected readonly payer = signal(inject(AuthService).user()?.mobile ?? '');
  protected readonly payerNumber = computed(() => normalizeMsisdn(this.payer()));
  /** The formatted number while waiting for a phone approval, else null. */
  protected readonly phoneWait = signal<string | null>(null);
  protected readonly canStart = computed(
    () =>
      !!this.account() &&
      !!this.selectedRail() &&
      this.amount() !== null &&
      !this.amountProblem() &&
      (!this.onPhone() || !!this.payerNumber()),
  );

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });
    this.bank.rails().subscribe({
      next: (r) => {
        this.rails.set(r);
        this.railsLoading.set(false);
      },
      error: (e) => {
        this.railsError.set(errorText(e));
        this.railsLoading.set(false);
      },
    });

    // Default to the requested, else the first USD, else the first active account.
    effect(() => {
      const accounts = this.activeAccounts();
      untracked(() => {
        if (!accounts.length || accounts.some((a) => a.accountNumber === this.account())) return;
        const wanted = accounts.find((a) => a.accountNumber === this.accountParam());
        this.account.set((wanted ?? accounts.find((a) => a.currency === 'USD') ?? accounts[0]).accountNumber);
      });
    });

    // Keep a valid method selected when the account (currency) or the list changes.
    effect(() => {
      const methods = this.methods();
      untracked(() => {
        if (!methods.some((m) => m.code === this.rail())) this.rail.set(methods[0]?.code ?? '');
      });
    });

    // Back from the provider: the API already captured, so read the result (and finish it if still open).
    effect(() => {
      const id = this.topUpParam();
      if (id) untracked(() => this.resume(id));
    });

    inject(DestroyRef).onDestroy(() => this.poll?.unsubscribe());
  }

  private resume(id: string): void {
    this.busy.set(true);
    this.bank.captureTopUp(id).subscribe({
      next: (t) => {
        this.busy.set(false);
        this.topUp.set(t);
        if (t.status !== 'CREATED') return this.finish(t);
        this.step.set('waiting');
        this.startPolling(t.id);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorText(e));
      },
    });
  }

  protected start(): void {
    const amount = this.amount();
    const rail = this.selectedRail();
    if (!this.canStart() || amount === null || !rail) return;
    // Same key while the details are unchanged, so a double click or retry cannot open two top-ups.
    const payer = this.onPhone() ? (this.payerNumber() ?? undefined) : undefined;
    const fingerprint = `${this.account()}|${rail.code}|${amount}|${payer ?? ''}`;
    if (fingerprint !== this.keyFor || !this.idempotencyKey) {
      this.idempotencyKey = crypto.randomUUID();
      this.keyFor = fingerprint;
    }
    this.busy.set(true);
    this.error.set(null);
    this.bank
      .startTopUp({ accountNumber: this.account(), amount, rail: rail.code, client: 'WEB', payer }, this.idempotencyKey)
      .subscribe({
        next: (t) => {
          this.topUp.set(t);
          if (t.status !== 'CREATED') return this.finish(t);
          if (rail.simulated) return this.check();
          if (!t.approvalUrl) {
            // Phone rail: nothing to open; the customer approves on their phone while we keep checking.
            this.busy.set(false);
            this.phoneWait.set(payer ? formatMsisdn(payer) : null);
            this.step.set('waiting');
            return this.startPolling(t.id, !!payer);
          }
          // Leave for the provider in this tab; it sends the user back to /add-money?topup=<id>.
          this.redirect(t.approvalUrl);
        },
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorText(e));
        },
      });
  }

  /** Asks the API to finish the top-up now (it captures with the provider if the user approved). */
  protected check(): void {
    const t = this.topUp();
    if (!t) return;
    this.busy.set(true);
    this.error.set(null);
    this.bank.captureTopUp(t.id).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.topUp.set(r);
        if (r.status !== 'CREATED') this.finish(r);
        else if (this.step() === 'waiting') this.error.set(`${r.railName} hasn't confirmed yet. Finish paying in the other tab.`);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorText(e));
      },
    });
  }

  /** The return page usually captures; reading the status every few seconds notices it. */
  /** {@code ask}: ask the provider each time (phone rails, where nothing else finishes it); else just read it. */
  private startPolling(id: string, ask = false): void {
    this.poll?.unsubscribe();
    this.poll = timer(3000, 3000)
      .pipe(switchMap(() => (ask ? this.bank.captureTopUp(id) : this.bank.topUp(id))))
      .subscribe({
        next: (t) => {
          if (t.status !== 'CREATED') this.finish(t);
        },
        error: () => {},
      });
  }

  private finish(t: TopUp): void {
    this.poll?.unsubscribe();
    this.topUp.set(t);
    this.step.set('done');
    this.idempotencyKey = null;
    this.keyFor = '';
    if (t.status === 'COMPLETED') this.bank.loadAccounts().subscribe({ error: () => {} });
  }

  protected reset(): void {
    this.poll?.unsubscribe();
    // Drop ?topup= so a reload does not show the old result again.
    if (this.topUpParam()) history.replaceState(history.state, '', location.pathname);
    this.topUp.set(null);
    this.error.set(null);
    this.amountText.set('');
    this.step.set('details');
  }

  /** Separate so tests can replace it. */
  protected redirect(url: string): void {
    window.location.assign(url);
  }

  protected copyRef(ref: string): void {
    void copyText(this.toast, ref, 'Reference copied');
  }
}
