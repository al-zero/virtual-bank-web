import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { errorText, toApiError } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { AccountDetails, Recipient, TransferResult } from '../../core/models';
import { AccountNumberPipe, MoneyPipe, formatMoney, initials, isValidAccountNumber, parseAmount, decimalsHint } from '../../shared/format';
import { Icon } from '../../shared/icon';
import { ToastService, copyText } from '../../shared/toast';

type Step = 'details' | 'review' | 'done';

/**
 * Send money in three steps: details (with a live recipient check), review + PIN, receipt.
 * One Idempotency-Key per reviewed transfer: a retry after a timeout or a wrong PIN can never send twice.
 */
@Component({
  selector: 'vb-send',
  imports: [FormsModule, RouterLink, DatePipe, MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap-send fade-in">
      <div class="page-head">
        <div>
          <h1>Send money</h1>
          <p class="muted">To any Virtual Bank account in the same currency.</p>
        </div>
      </div>

      <ol class="steps" aria-label="Progress">
        <li [class.on]="true">Details</li>
        <li [class.on]="step() !== 'details'">Review</li>
        <li [class.on]="step() === 'done'">Done</li>
      </ol>

      @if (auth.user() && !auth.user()!.pinSet) {
        <div class="alert alert-warning">
          <vb-icon name="shield" [size]="18" />
          <span class="grow">You need a transaction PIN before you can send money.</span>
          <a routerLink="/settings" fragment="pin" class="btn btn-sm btn-outline">Set PIN</a>
        </div>
      }

      @switch (step()) {
        @case ('details') {
          <form class="card stack" (ngSubmit)="toReview()" novalidate>
            <div class="field">
              <label for="from">From</label>
              <select id="from" class="input" name="from" [ngModel]="from()" (ngModelChange)="from.set($event)">
                @for (a of activeAccounts(); track a.accountNumber) {
                  <option [value]="a.accountNumber">{{ a.currency }} · {{ a.accountNumber | acct }} · {{ a.balance | money: a.currency }}</option>
                }
              </select>
              @if (fromDetails(); as d) {
                <span class="hint">
                  Available {{ d.balance | money: d.currency }} · up to {{ d.transferLimits.perTransferMax | money: d.currency }} per transfer ·
                  {{ d.transferLimits.remainingToday | money: d.currency }} left today
                </span>
              }
            </div>

            <div class="field">
              <label for="to">Recipient account number</label>
              <div class="input-wrap">
                <vb-icon name="user" [size]="18" />
                <input id="to" class="input mono" name="to" inputmode="numeric" maxlength="12" autocomplete="off"
                  placeholder="10-digit account number" [ngModel]="to()" (ngModelChange)="to.set(digits($event))" />
              </div>
              @if (lookupState() === 'busy') {
                <span class="hint row"><span class="spinner"></span> Checking account…</span>
              } @else if (recipient(); as r) {
                <div class="recipient" [class.warn]="currencyMismatch()">
                  <span class="avatar">{{ initialsOf(r.holderName) }}</span>
                  <div class="grow">
                    <b>{{ r.holderName }}</b>
                    <div class="subtle">{{ r.currency }} account · {{ r.accountNumber | acct }}</div>
                  </div>
                  @if (currencyMismatch()) {
                    <span class="badge badge-warning">{{ r.currency }} only</span>
                  } @else {
                    <span class="badge badge-success">Verified</span>
                  }
                </div>
                @if (currencyMismatch()) {
                  <span class="error-text">This account holds {{ r.currency }}. Pick your {{ r.currency }} account to send to it.</span>
                }
              } @else if (lookupError()) {
                <span class="error-text">{{ lookupError() }}</span>
              }
            </div>

            <div class="field">
              <label for="amount">Amount</label>
              <div class="amount">
                <span class="ccy">{{ fromDetails()?.currency ?? '' }}</span>
                <input id="amount" class="input input-xl num" name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"
                  [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
              </div>
              @if (amountProblem(); as p) { <span class="error-text">{{ p }}</span> }
            </div>

            <div class="field">
              <label for="desc">Reference <span class="subtle">(optional)</span></label>
              <input id="desc" class="input" name="desc" maxlength="140" placeholder="What's it for?"
                [ngModel]="description()" (ngModelChange)="description.set($event)" />
            </div>

            <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="!canReview()">
              Continue <vb-icon name="chevron" [size]="18" />
            </button>
          </form>
        }

        @case ('review') {
          <form class="card stack" (ngSubmit)="send()" novalidate>
            <div class="summary">
              <span class="subtle">You're sending</span>
              <span class="sum num">{{ amount() | money: currency() }}</span>
              <span class="muted">to <b>{{ recipient()?.holderName }}</b></span>
            </div>
            <dl class="rows">
              <div><dt>From</dt><dd class="mono">{{ from() | acct }}</dd></div>
              <div><dt>To</dt><dd class="mono">{{ to() | acct }}</dd></div>
              @if (description()) { <div><dt>Reference</dt><dd>{{ description() }}</dd></div> }
              <div><dt>Fee</dt><dd>Free</dd></div>
              <div><dt>Balance after</dt><dd class="num">{{ balanceAfter() | money: currency() }}</dd></div>
            </dl>

            <div class="field">
              <label for="pin">Transaction PIN</label>
              <input id="pin" class="input pin-input mono" name="pin" type="password" inputmode="numeric" maxlength="6"
                autocomplete="off" placeholder="••••••" [ngModel]="pin()" (ngModelChange)="pin.set(digits($event))" />
            </div>

            @if (sendError(); as e) {
              <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span>
                @if (pinIssue()) { <a routerLink="/settings" fragment="pin">Settings</a> }
              </div>
            }

            <div class="row">
              <button type="button" class="btn btn-outline btn-lg" (click)="step.set('details')" [disabled]="sending()">Back</button>
              <button class="btn btn-primary btn-lg grow" type="submit" [disabled]="sending() || pin().length !== 6">
                @if (sending()) { <span class="spinner"></span> Sending… } @else { <vb-icon name="lock" [size]="18" /> Send {{ amount() | money: currency() }} }
              </button>
            </div>
          </form>
        }

        @case ('done') {
          @if (result(); as r) {
            <div class="card receipt stack">
              <div class="tick"><vb-icon name="check" [size]="34" /></div>
              <div class="summary">
                <span class="sum num">{{ r.amount | money: r.currency }}</span>
                <span class="muted">sent to <b>{{ r.recipientName }}</b></span>
              </div>
              <dl class="rows">
                <div><dt>Reference</dt><dd class="mono">{{ r.reference }}
                  <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="copyRef(r.reference)" aria-label="Copy reference"><vb-icon name="copy" [size]="14" /></button></dd></div>
                <div><dt>To</dt><dd class="mono">{{ r.toAccountNumber | acct }}</dd></div>
                @if (r.description) { <div><dt>Reference note</dt><dd>{{ r.description }}</dd></div> }
                <div><dt>Date</dt><dd>{{ r.createdAt | date: 'd MMM y, HH:mm' }}</dd></div>
                <div><dt>New balance</dt><dd class="num">{{ r.balanceAfter | money: r.currency }}</dd></div>
              </dl>
              <div class="row">
                <button class="btn btn-outline btn-lg grow" (click)="again()">Send another</button>
                <a class="btn btn-primary btn-lg grow" routerLink="/">Done</a>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .wrap-send { max-width: 560px; display: grid; gap: 22px; }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; list-style: none; padding: 0; margin: 0; counter-reset: s; }
    .steps li { counter-increment: s; font-size: .8125rem; font-weight: 600; color: var(--text-3); padding-top: 10px; border-top: 3px solid var(--surface-3); }
    .steps li::before { content: counter(s) '. '; }
    .steps li.on { color: var(--primary); border-color: var(--primary); }
    .recipient { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 14px; background: var(--success-soft); }
    .recipient.warn { background: var(--warning-soft); }
    .amount { position: relative; }
    .amount .ccy { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); font-weight: 700; color: var(--text-3); }
    .amount .input { padding-left: 72px; }
    .summary { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 8px 0 4px; }
    .sum { font-size: 2.5rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.1; }
    .rows { display: grid; margin: 0; border: 1px solid var(--border); border-radius: 14px; }
    .rows > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { color: var(--text-3); font-size: .875rem; }
    .rows dd { margin: 0; font-weight: 600; text-align: right; display: flex; align-items: center; gap: 4px; }
    .receipt { text-align: center; }
    .tick {
      align-self: center; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: var(--success); color: #fff; box-shadow: 0 0 0 10px var(--success-soft); animation: pop .45s cubic-bezier(.2,1.4,.4,1) both;
    }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class Send implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);

  /** ?from=<accountNumber> preselects the source account. */
  readonly fromParam = input<string>(undefined, { alias: 'from' });

  protected readonly step = signal<Step>('details');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly amountText = signal('');
  protected readonly description = signal('');
  protected readonly pin = signal('');

  protected readonly fromDetails = signal<AccountDetails | null>(null);
  protected readonly recipient = signal<Recipient | null>(null);
  protected readonly lookupState = signal<'idle' | 'busy'>('idle');
  protected readonly lookupError = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly sendError = signal<string | null>(null);
  protected readonly pinIssue = signal(false);
  protected readonly result = signal<TransferResult | null>(null);

  private idempotencyKey: string | null = null;
  private keyFor = '';
  private lookupSub: Subscription | null = null;

  protected readonly activeAccounts = computed(() => (this.bank.accounts() ?? []).filter((a) => a.status === 'ACTIVE'));
  protected readonly currency = computed(() => this.fromDetails()?.currency ?? 'USD');
  protected readonly amount = computed(() => parseAmount(this.amountText(), this.currency()));
  protected readonly currencyMismatch = computed(() => {
    const r = this.recipient();
    return !!r && !!this.fromDetails() && r.currency !== this.fromDetails()!.currency;
  });
  protected readonly amountProblem = computed(() => {
    const text = this.amountText().trim();
    if (!text) return null;
    const a = this.amount();
    if (a === null) return decimalsHint(this.currency());
    const d = this.fromDetails();
    if (!d) return null;
    if (a > d.balance) return `That's more than your available ${formatMoney(d.balance, d.currency)}.`;
    if (a > d.transferLimits.perTransferMax) return `The most per transfer is ${formatMoney(d.transferLimits.perTransferMax, d.currency)}.`;
    if (a > d.transferLimits.remainingToday) return `You have ${formatMoney(d.transferLimits.remainingToday, d.currency)} left to send today.`;
    return null;
  });
  protected readonly canReview = computed(
    () => !!this.fromDetails() && !!this.recipient() && !this.currencyMismatch() && this.amount() !== null && !this.amountProblem(),
  );
  protected readonly balanceAfter = computed(() => (this.fromDetails()?.balance ?? 0) - (this.amount() ?? 0));

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });

    // Default to the requested or first active account.
    effect(() => {
      const accounts = this.activeAccounts();
      untracked(() => {
        if (!accounts.length || accounts.some((a) => a.accountNumber === this.from())) return;
        const wanted = this.fromParam();
        this.from.set(accounts.find((a) => a.accountNumber === wanted)?.accountNumber ?? accounts[0].accountNumber);
      });
    });

    // Fresh balance + limits for the chosen source account.
    effect(() => {
      const n = this.from();
      if (!n) return;
      untracked(() => {
        this.fromDetails.set(null);
        this.bank.account(n).subscribe({ next: (d) => this.fromDetails.set(d), error: () => {} });
      });
    });

    // Recipient check once the number is complete and passes the check digit.
    effect(() => {
      const n = this.to();
      untracked(() => this.lookup(n));
    });
  }

  ngOnInit(): void {
    this.auth.loadProfile().subscribe({ error: () => {} });
  }

  protected digits(v: string): string {
    return (v ?? '').replace(/\D/g, '');
  }

  protected initialsOf(name: string): string {
    return initials(name.replace('.', ''));
  }

  private lookup(n: string): void {
    this.lookupSub?.unsubscribe();
    this.recipient.set(null);
    this.lookupError.set(null);
    this.lookupState.set('idle');
    if (n.length < 10) return;
    if (!isValidAccountNumber(n)) {
      this.lookupError.set("That account number doesn't look right. Check the digits.");
      return;
    }
    if (this.activeAccounts().some((a) => a.accountNumber === n)) {
      this.lookupError.set("That's one of your own accounts.");
      return;
    }
    this.lookupState.set('busy');
    this.lookupSub = this.bank.lookup(n).subscribe({
      next: (r) => {
        this.lookupState.set('idle');
        this.recipient.set(r);
      },
      error: (e) => {
        this.lookupState.set('idle');
        this.lookupError.set(errorText(e));
      },
    });
  }

  protected toReview(): void {
    if (!this.canReview()) return;
    // New key only when what is being sent changes (the API matches keys on from, to and amount).
    const fingerprint = `${this.from()}|${this.to()}|${this.amount()}`;
    if (fingerprint !== this.keyFor || !this.idempotencyKey) {
      this.idempotencyKey = crypto.randomUUID();
      this.keyFor = fingerprint;
    }
    this.pin.set('');
    this.sendError.set(null);
    this.pinIssue.set(false);
    this.step.set('review');
  }

  protected send(): void {
    const amount = this.amount();
    if (amount === null || !this.idempotencyKey) return;
    this.sending.set(true);
    this.sendError.set(null);
    this.pinIssue.set(false);
    const description = this.description().trim();
    this.bank
      .transfer(
        { fromAccountNumber: this.from(), toAccountNumber: this.to(), amount, pin: this.pin(), ...(description ? { description } : {}) },
        this.idempotencyKey,
      )
      .subscribe({
        next: (r) => {
          this.sending.set(false);
          this.result.set(r);
          this.step.set('done');
          this.idempotencyKey = null;
          this.keyFor = '';
          this.bank.loadAccounts().subscribe({ error: () => {} });
        },
        error: (err) => {
          this.sending.set(false);
          const e = toApiError(err);
          this.pin.set('');
          this.pinIssue.set(['PIN_LOCKED', 'PIN_NOT_SET'].includes(e.code));
          this.sendError.set(errorText(e));
        },
      });
  }

  protected again(): void {
    this.to.set('');
    this.amountText.set('');
    this.description.set('');
    this.result.set(null);
    this.step.set('details');
    const n = this.from();
    this.from.set('');
    this.from.set(n);
  }

  protected copyRef(ref: string): void {
    void copyText(this.toast, ref, 'Reference copied');
  }
}
