import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { AccountDetails, Transaction } from '../../core/models';
import { AccountCard } from '../../shared/account-card';
import { MoneyPipe } from '../../shared/format';
import { Icon } from '../../shared/icon';
import { TransactionList } from '../../shared/transaction-list';

@Component({
  selector: 'vb-dashboard',
  imports: [RouterLink, Icon, AccountCard, TransactionList, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg fade-in">
      <div class="page-head">
        <div>
          <p class="subtle">{{ greeting() }}</p>
          <h1>{{ firstName() }}</h1>
        </div>
        <div class="row">
          <button class="btn btn-outline btn-sm" (click)="hidden.set(!hidden())">
            <vb-icon [name]="hidden() ? 'eye' : 'eyeOff'" [size]="16" /> {{ hidden() ? 'Show' : 'Hide' }} balances
          </button>
        </div>
      </div>

      @if (auth.user() && !auth.user()!.pinSet) {
        <div class="alert alert-warning">
          <vb-icon name="shield" [size]="18" />
          <span class="grow">Set a 6-digit transaction PIN to start sending money.</span>
          <a routerLink="/settings" fragment="pin" class="btn btn-sm btn-outline">Set PIN</a>
        </div>
      }

      @if (error()) {
        <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
      }

      <section class="cards">
        @if (bank.accounts(); as accounts) {
          @for (a of accounts; track a.accountNumber) {
            <a [routerLink]="['/accounts', a.accountNumber]" class="card-link" [class.selected]="a.accountNumber === selected()"
              (click)="pick($event, a.accountNumber)">
              <vb-account-card [account]="a" [hidden]="hidden()" />
            </a>
          }
          @if (accounts.length < 2) {
            <a routerLink="/accounts" class="add-card">
              <vb-icon name="plus" [size]="22" />
              <b>Open another currency</b>
              <span class="subtle">Hold USD and ZWG side by side</span>
            </a>
          }
        } @else {
          <div class="skeleton" style="height:190px;border-radius:22px"></div>
          <div class="skeleton" style="height:190px;border-radius:22px"></div>
        }
      </section>

      <section class="actions">
        <a routerLink="/send" class="action"><span class="action-icon primary"><vb-icon name="send" [size]="20" /></span>Send money</a>
        <a routerLink="/add-money" [queryParams]="selected() ? { account: selected() } : {}" class="action">
          <span class="action-icon"><vb-icon name="coins" [size]="20" /></span>Add money</a>
        <a [routerLink]="selected() ? ['/accounts', selected()] : '/accounts'" class="action">
          <span class="action-icon"><vb-icon name="wallet" [size]="20" /></span>Account details</a>
        <a routerLink="/accounts" class="action"><span class="action-icon"><vb-icon name="plus" [size]="20" /></span>New account</a>
        <a routerLink="/withdraw" [queryParams]="selected() ? { account: selected() } : {}" class="action">
          <span class="action-icon"><vb-icon name="up" [size]="20" /></span>Withdraw</a>
        <a routerLink="/move" class="action"><span class="action-icon"><vb-icon name="swap" [size]="20" /></span>Move money</a>
        <a routerLink="/convert" [queryParams]="selected() ? { from: selected() } : {}" class="action">
          <span class="action-icon"><vb-icon name="refresh" [size]="20" /></span>Convert</a>
      </section>

      <div class="grid">
        <section class="card flush">
          <div class="card-head">
            <h2>Recent activity</h2>
            @if (selected()) {
              <a [routerLink]="['/accounts', selected()]" class="subtle">See all</a>
            }
          </div>
          <vb-transaction-list [items]="recent()" [currency]="details()?.currency ?? 'USD'" [loading]="loadingTx()" />
        </section>

        <aside class="stack">
          <section class="card">
            <div class="card-head"><h2>Today's limit</h2><span class="badge plain">{{ details()?.currency }}</span></div>
            @if (details(); as d) {
              <div class="stack-sm">
                <div class="row-between">
                  <span class="num big">{{ d.transferLimits.remainingToday | money: d.currency }}</span>
                  <span class="subtle">left</span>
                </div>
                <div class="progress"><span [style.width.%]="usedPct()"></span></div>
                <div class="row-between subtle">
                  <span>Used {{ d.transferLimits.usedToday | money: d.currency }}</span>
                  <span>of {{ d.transferLimits.dailyMax | money: d.currency }}</span>
                </div>
                <hr class="divider" style="margin:10px 0" />
                <div class="row-between subtle"><span>Per transfer</span><b class="num" style="color:var(--text)">{{ d.transferLimits.perTransferMax | money: d.currency }}</b></div>
                <p class="hint">Resets at midnight UTC.</p>
              </div>
            } @else {
              <div class="stack-sm"><div class="skeleton" style="height:28px;width:60%"></div><div class="skeleton" style="height:8px"></div></div>
            }
          </section>

          <section class="card tip">
            <vb-icon name="shield" [size]="22" />
            <div>
              <h3>Your money, protected</h3>
              <p class="subtle">Every transfer needs your PIN. Three wrong tries lock it for 30 minutes.</p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 18px; }
    .card-link { display: block; border-radius: 24px; text-decoration: none !important; outline-offset: 4px; transition: transform .2s; }
    .card-link:hover { transform: translateY(-2px); }
    .card-link.selected { outline: 2px solid var(--primary); }
    .add-card {
      display: grid; place-content: center; justify-items: center; gap: 6px; min-height: 190px; border-radius: 22px;
      border: 2px dashed var(--border-strong); color: var(--text-2); text-decoration: none !important; text-align: center; padding: 16px;
    }
    .add-card:hover { border-color: var(--primary); color: var(--primary); background: var(--primary-soft); }
    .actions { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; }
    .action {
      display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 16px; background: var(--surface);
      border: 1px solid var(--border); color: var(--text); font-weight: 600; text-decoration: none !important; font-size: .9rem;
      transition: border-color .15s, box-shadow .15s;
    }
    .action:hover { border-color: var(--primary); box-shadow: var(--shadow); }
    .action-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: var(--surface-2); color: var(--text-2); flex: none; }
    .action-icon.primary { background: var(--primary); color: #fff; }
    .grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
    .big { font-size: 1.5rem; font-weight: 750; letter-spacing: -0.02em; }
    .tip { display: flex; gap: 14px; background: var(--primary-soft); border-color: transparent; }
    .tip > .vb-icon { color: var(--primary); }
    .tip p { margin-top: 4px; }
    @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
    @media (max-width: 700px) {
      .actions { grid-template-columns: repeat(3, 1fr); gap: 6px; }
      .action { flex-direction: column; text-align: center; gap: 6px; padding: 12px 6px; font-size: .75rem; }
      .cards { grid-template-columns: 1fr; }
    }
  `,
})
export class Dashboard {
  protected readonly auth = inject(AuthService);
  protected readonly bank = inject(BankService);

  protected readonly hidden = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected readonly details = signal<AccountDetails | null>(null);
  protected readonly recent = signal<Transaction[]>([]);
  protected readonly loadingTx = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(' ')[0] ?? '');
  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });
  protected readonly usedPct = computed(() => {
    const l = this.details()?.transferLimits;
    return l && l.dailyMax > 0 ? Math.min(100, (l.usedToday / l.dailyMax) * 100) : 0;
  });

  constructor() {
    // Fresh balances every time the dashboard opens.
    this.bank.loadAccounts().subscribe({ error: (e) => this.error.set(errorText(e)) });
    this.auth.loadProfile().subscribe({ error: () => {} });

    effect(() => {
      const accounts = this.bank.accounts();
      if (accounts?.length && !untracked(this.selected)) this.selected.set(accounts[0].accountNumber);
    });
    effect(() => {
      const n = this.selected();
      if (n) untracked(() => this.loadAccount(n));
    });
  }

  /** On the dashboard a click picks the account; ctrl/cmd-click still opens it. */
  protected pick(e: MouseEvent, accountNumber: string): void {
    if (e.metaKey || e.ctrlKey) return;
    if (this.selected() !== accountNumber) {
      e.preventDefault();
      this.selected.set(accountNumber);
    }
  }

  private loadAccount(n: string): void {
    this.loadingTx.set(true);
    this.bank.account(n).subscribe({ next: (d) => this.details.set(d), error: (e) => this.error.set(errorText(e)) });
    this.bank.transactions(n, 0, 6).subscribe({
      next: (p) => {
        this.recent.set(p.items);
        this.loadingTx.set(false);
      },
      error: (e) => {
        this.loadingTx.set(false);
        this.error.set(errorText(e));
      },
    });
  }
}
