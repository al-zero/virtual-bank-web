import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorText, toApiError } from '../../core/api-error';
import { BankService } from '../../core/bank.service';
import { AccountDetails, Transaction } from '../../core/models';
import { AccountCard } from '../../shared/account-card';
import { MoneyPipe, decimalsHint, parseAmount } from '../../shared/format';
import { Icon } from '../../shared/icon';
import { ToastService } from '../../shared/toast';
import { TransactionList } from '../../shared/transaction-list';

const PAGE = 20;

@Component({
  selector: 'vb-account-detail',
  imports: [RouterLink, FormsModule, DatePipe, AccountCard, TransactionList, MoneyPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg fade-in">
      <a routerLink="/accounts" class="row subtle"><vb-icon name="back" [size]="16" /> All accounts</a>

      @if (error()) {
        <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
      }

      @if (account(); as a) {
        <div class="top">
          <vb-account-card [account]="a" />
          <div class="card stack">
            <div class="row-between"><h2>Transfer limits</h2><span class="subtle">Today</span></div>
            <div class="stack-sm">
              <div class="progress"><span [style.width.%]="usedPct()"></span></div>
              <div class="row-between subtle">
                <span>{{ a.transferLimits.usedToday | money: a.currency }} used</span>
                <span>{{ a.transferLimits.remainingToday | money: a.currency }} left</span>
              </div>
            </div>
            <dl class="facts">
              <div><dt>Daily limit</dt><dd class="num">{{ a.transferLimits.dailyMax | money: a.currency }}</dd></div>
              <div><dt>Per transfer</dt><dd class="num">{{ a.transferLimits.perTransferMax | money: a.currency }}</dd></div>
              <div><dt>Opened</dt><dd>{{ a.createdAt | date: 'd MMM y' }}</dd></div>
            </dl>
            <div class="row wrap">
              <a class="btn btn-primary grow" routerLink="/send" [queryParams]="{ from: a.accountNumber }"><vb-icon name="send" [size]="18" /> Send</a>
              <button class="btn btn-outline grow" (click)="fundOpen.set(!fundOpen())"><vb-icon name="sparkle" [size]="18" /> Add test money</button>
            </div>
            @if (fundOpen()) {
              <form class="fund" (ngSubmit)="fund()">
                <input class="input" [(ngModel)]="fundAmount" name="amount" inputmode="decimal" placeholder="Amount, e.g. 500" aria-label="Amount" />
                <button class="btn btn-primary" type="submit" [disabled]="funding()">
                  @if (funding()) { <span class="spinner"></span> } Add
                </button>
              </form>
              <p class="hint">Development only: the API must run with DEV_TOOLS_ENABLED=true.</p>
            }
          </div>
        </div>
      } @else if (!error()) {
        <div class="top"><div class="skeleton" style="height:190px;border-radius:22px"></div><div class="skeleton" style="height:190px;border-radius:20px"></div></div>
      }

      <section class="card flush">
        <div class="card-head"><h2>Transactions</h2>
          <button class="btn btn-ghost btn-sm" (click)="reload()" aria-label="Refresh"><vb-icon name="refresh" [size]="16" /></button>
        </div>
        <vb-transaction-list [items]="items()" [currency]="account()?.currency ?? 'USD'" [loading]="loading()" />
        @if (hasMore()) {
          <div style="padding: 12px 22px 20px">
            <button class="btn btn-outline btn-block" (click)="more()" [disabled]="loading()">
              @if (loading()) { <span class="spinner"></span> } Load more
            </button>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
    .facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 0; }
    .facts dt { font-size: .75rem; color: var(--text-3); }
    .facts dd { margin: 2px 0 0; font-weight: 650; }
    .fund { display: flex; gap: 8px; }
    @media (max-width: 900px) { .top { grid-template-columns: 1fr; } }
  `,
})
export class AccountDetail {
  private readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);

  /** Route param :number (withComponentInputBinding). */
  readonly number = input.required<string>();

  protected readonly account = signal<AccountDetails | null>(null);
  protected readonly items = signal<Transaction[]>([]);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fundOpen = signal(false);
  protected readonly funding = signal(false);
  protected fundAmount = '';
  private page = 0;

  protected readonly usedPct = computed(() => {
    const l = this.account()?.transferLimits;
    return l && l.dailyMax > 0 ? Math.min(100, (l.usedToday / l.dailyMax) * 100) : 0;
  });

  constructor() {
    effect(() => {
      this.number();
      untracked(() => this.reload());
    });
  }

  protected reload(): void {
    this.error.set(null);
    this.bank.account(this.number()).subscribe({
      next: (a) => this.account.set(a),
      error: (e) => this.error.set(errorText(e)),
    });
    this.page = 0;
    this.items.set([]);
    this.fetch();
  }

  protected more(): void {
    this.page++;
    this.fetch();
  }

  private fetch(): void {
    this.loading.set(true);
    this.bank.transactions(this.number(), this.page, PAGE).subscribe({
      next: (p) => {
        this.items.update((list) => (p.page === 0 ? p.items : [...list, ...p.items]));
        this.hasMore.set(p.hasMore);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(errorText(e));
      },
    });
  }

  protected fund(): void {
    const amount = parseAmount(this.fundAmount, this.account()?.currency);
    if (amount === null) {
      this.error.set(decimalsHint(this.account()?.currency));
      return;
    }
    this.funding.set(true);
    this.error.set(null);
    this.bank.devFund(this.number(), amount).subscribe({
      next: () => {
        this.funding.set(false);
        this.fundAmount = '';
        this.fundOpen.set(false);
        this.toast.show('Test money added');
        this.reload();
        this.bank.loadAccounts().subscribe({ error: () => {} });
      },
      error: (e) => {
        this.funding.set(false);
        const err = toApiError(e);
        this.error.set(
          err.status === 404 || (err.status === 500 && err.code === 'INTERNAL_ERROR')
            ? 'Test funding is off. Restart the API with DEV_TOOLS_ENABLED=true.'
            : errorText(err),
        );
      },
    });
  }
}
