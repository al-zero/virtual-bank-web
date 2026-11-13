import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { errorText } from '../../core/api-error';
import { BankService } from '../../core/bank.service';
import { RailAccount } from '../../core/models';
import { MoneyPipe } from '../../shared/format';
import { Icon } from '../../shared/icon';

/**
 * Operators only: the bank's PayPal business account (balance and transactions straight from PayPal), set against
 * what our ledger says PayPal should hold. Each PayPal payment is matched to the top-up it paid for.
 */
@Component({
  selector: 'vb-paypal-account',
  imports: [DatePipe, MoneyPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap fade-in">
      <div class="page-head">
        <div>
          <h1>PayPal account</h1>
          <p class="muted">The bank's PayPal business account. Operators only.</p>
        </div>
        <div class="row">
          <select class="input input-sm" [value]="days()" (change)="setDays($any($event.target).value)" aria-label="Period">
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
          <button class="btn btn-outline btn-sm" (click)="load()" [disabled]="loading()">
            <vb-icon name="refresh" [size]="16" /> Refresh
          </button>
        </div>
      </div>

      @if (error(); as e) {
        <div class="alert alert-error"><vb-icon name="alert" [size]="18" /><span class="grow">{{ e }}</span></div>
      }

      @if (loading() && !data()) {
        <div class="skeleton" style="height:140px;border-radius:18px"></div>
        <div class="skeleton" style="height:320px;border-radius:18px"></div>
      }

      @if (data(); as d) {
        @for (w of d.warnings; track w) {
          <div class="alert alert-warning"><vb-icon name="info" [size]="18" /><span class="grow">{{ w }}</span></div>
        }

        <section class="tiles">
          @for (c of d.ledger; track c.currency) {
            <div class="card tile">
              <span class="subtle">PayPal balance{{ c.asOf ? ' · as of ' + (c.asOf | date: 'd MMM, HH:mm') : '' }}</span>
              <span class="big num">{{ c.reported === null ? '—' : (c.reported | money: c.currency) }}</span>
              <dl class="mini">
                <div><dt>Our ledger at that time</dt><dd class="num">{{ c.expected | money: c.currency }}</dd></div>
                <div><dt>Difference</dt>
                  <dd class="num" [class.neg]="(c.difference ?? 0) < 0">{{ c.difference === null ? '—' : (c.difference | money: c.currency) }}</dd></div>
                <div><dt>Our ledger now</dt><dd class="num">{{ c.expectedNow | money: c.currency }}</dd></div>
              </dl>
              <span class="subtle small">Both figures are taken at PayPal's report time. A difference is usually PayPal's fees.</span>
            </div>
          }
          <div class="card tile">
            <span class="subtle">Top-ups waiting for the customer</span>
            <span class="big num">{{ d.openTopUps }}</span>
            <span class="subtle small">Started but not approved at PayPal yet. No money has moved for these.</span>
          </div>
        </section>

        <section class="card flush">
          <div class="card-head">
            <h2>Transactions</h2>
            <span class="subtle">Last {{ d.days }} days · as of {{ d.asOf | date: 'd MMM, HH:mm' }}</span>
          </div>
          @if (!d.transactions.length) {
            <p class="empty muted">No PayPal transactions in this period.</p>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr><th>Date</th><th>Type</th><th>From</th><th class="r">Amount</th><th class="r">Fee</th><th>Status</th><th>Top-up</th></tr>
                </thead>
                <tbody>
                  @for (t of d.transactions; track t.id) {
                    <tr>
                      <td class="nowrap">{{ t.at ? (t.at | date: 'd MMM, HH:mm') : '—' }}</td>
                      <td>{{ t.type }}</td>
                      <td>
                        <div>{{ t.payerName ?? '—' }}</div>
                        @if (t.payerEmail) { <div class="subtle small">{{ t.payerEmail }}</div> }
                      </td>
                      <td class="r num" [class.neg]="(t.amount ?? 0) < 0">{{ t.amount === null ? '—' : (t.amount | money: t.currency) }}</td>
                      <td class="r num subtle">{{ t.fee === null ? '—' : (t.fee | money: t.currency) }}</td>
                      <td><span class="badge" [class.badge-success]="t.status === 'Completed'" [class.badge-warning]="t.status === 'Pending'">{{ t.status }}</span></td>
                      <td>
                        @if (t.matchedTopUp; as m) {
                          <span class="badge" [class.badge-success]="m.status === 'COMPLETED'" [class.badge-warning]="m.status !== 'COMPLETED'"
                            [title]="m.id">{{ m.status === 'COMPLETED' ? 'Credited' : m.status.toLowerCase() }}</span>
                        } @else {
                          <span class="subtle small">Not a top-up</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .wrap { display: grid; gap: 20px; }
    .page-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
    .tile { display: grid; gap: 6px; align-content: start; }
    .big { font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; }
    .small { font-size: .8125rem; }
    .mini { display: grid; gap: 4px; margin: 4px 0; }
    .mini > div { display: flex; justify-content: space-between; gap: 8px; }
    .mini dt { color: var(--text-3); font-size: .875rem; }
    .mini dd { margin: 0; font-weight: 600; }
    .neg { color: var(--danger, #d92d20); }
    .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    .empty { padding: 24px; text-align: center; margin: 0; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .875rem; }
    th, td { text-align: left; padding: 10px 14px; border-top: 1px solid var(--border); vertical-align: top; }
    th { color: var(--text-3); font-weight: 600; font-size: .75rem; text-transform: uppercase; letter-spacing: .04em; border-top: 0; }
    .r { text-align: right; }
    .nowrap { white-space: nowrap; }
  `,
})
export class PayPalAccount {
  private readonly bank = inject(BankService);

  protected readonly days = signal(30);
  protected readonly data = signal<RailAccount | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected setDays(v: string): void {
    this.days.set(Number(v) || 30);
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.bank.railAccount('paypal', this.days()).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (e) => {
        this.error.set(errorText(e));
        this.loading.set(false);
      },
    });
  }
}
