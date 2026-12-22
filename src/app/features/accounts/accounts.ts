import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api-error';
import { BankService } from '../../core/bank.service';
import { SUPPORTED_CURRENCIES } from '../../core/models';
import { AccountCard } from '../../shared/account-card';
import { Icon } from '../../shared/icon';
import { ToastService } from '../../shared/toast';

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  ZWG: 'Zimbabwe Gold',
  AED: 'UAE Dirham',
  ZAR: 'South African Rand',
  GBP: 'British Pound',
  SAR: 'Saudi Riyal',
  CNY: 'Chinese Yuan',
  JPY: 'Japanese Yen',
  RUB: 'Russian Rouble',
};

@Component({
  selector: 'vb-accounts',
  imports: [RouterLink, AccountCard, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg fade-in">
      <div class="page-head">
        <div>
          <h1>Accounts</h1>
          <p class="muted">One account per currency. Transfers go between accounts of the same currency.</p>
        </div>
      </div>

      @if (error()) {
        <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
      }

      <section class="cards">
        @for (a of bank.accounts() ?? []; track a.accountNumber) {
          <a [routerLink]="['/accounts', a.accountNumber]" class="card-link"><vb-account-card [account]="a" /></a>
        }
      </section>

      @if (available().length) {
        <section class="card">
          <div class="card-head"><h2>Open a new account</h2></div>
          <div class="open-grid">
            @for (c of available(); track c) {
              <div class="open">
                <span class="flag">{{ c }}</span>
                <div class="grow">
                  <b>{{ names[c] ?? c }}</b>
                  <p class="subtle">Free to open. Starts at zero.</p>
                </div>
                <button class="btn btn-primary btn-sm" (click)="open(c)" [disabled]="opening() !== null">
                  @if (opening() === c) { <span class="spinner"></span> } @else { <vb-icon name="plus" [size]="16" /> } Open
                </button>
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 18px; }
    .card-link { display: block; border-radius: 24px; text-decoration: none !important; transition: transform .2s; }
    .card-link:hover { transform: translateY(-2px); }
    .open-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
    .open { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 14px; border: 1px solid var(--border); }
    .flag { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 14px; background: var(--primary-soft); color: var(--primary); font-weight: 800; font-size: .8125rem; }
  `,
})
export class Accounts {
  protected readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);
  protected readonly names = CURRENCY_NAMES;
  protected readonly opening = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly available = computed(() => {
    const held = new Set((this.bank.accounts() ?? []).map((a) => a.currency));
    return this.bank.accounts() ? SUPPORTED_CURRENCIES.filter((c) => !held.has(c)) : [];
  });

  constructor() {
    this.bank.loadAccounts().subscribe({ error: (e) => this.error.set(errorText(e)) });
  }

  protected open(currency: string): void {
    this.opening.set(currency);
    this.error.set(null);
    this.bank.openAccount(currency).subscribe({
      next: () => {
        this.opening.set(null);
        this.toast.show(`${currency} account opened`);
      },
      error: (e) => {
        this.opening.set(null);
        this.error.set(errorText(e));
      },
    });
  }
}
