import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Transaction } from '../core/models';
import { MoneyPipe, dayLabel } from './format';
import { Icon } from './icon';

/** Transactions grouped by day, newest first (the API already sorts them). */
@Component({
  selector: 'vb-transaction-list',
  imports: [Icon, MoneyPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading() && !items().length) {
      @for (i of [1, 2, 3, 4]; track i) {
        <div class="tx">
          <div class="skeleton" style="width:40px;height:40px;border-radius:12px"></div>
          <div class="grow stack-sm"><div class="skeleton" style="height:14px;width:45%"></div><div class="skeleton" style="height:12px;width:25%"></div></div>
          <div class="skeleton" style="height:16px;width:70px"></div>
        </div>
      }
    } @else if (!items().length) {
      <div class="empty">
        <vb-icon name="coins" [size]="36" />
        <div><b>No transactions yet</b><p class="subtle">Money you send or receive will show up here.</p></div>
      </div>
    } @else {
      @for (g of groups(); track g.label) {
        <div class="tx-group-label">{{ g.label }}</div>
        @for (t of g.items; track t.reference + t.direction) {
          <div class="tx">
            <span class="tx-icon" [class.credit]="t.direction === 'CREDIT'">
              <vb-icon [name]="t.type === 'FUNDING' ? 'sparkle' : t.direction === 'CREDIT' ? 'down' : 'up'" [size]="18" />
            </span>
            <div class="grow">
              <div class="tx-title">{{ title(t) }}</div>
              <div class="tx-meta">
                {{ t.createdAt | date: 'HH:mm' }}
                @if (t.counterpartyAccount) { · {{ t.counterpartyAccount }} }
                @if (t.description) { · {{ t.description }} }
              </div>
            </div>
            <div class="tx-amount" [class.credit]="t.direction === 'CREDIT'">
              {{ t.direction === 'CREDIT' ? '+' : '−' }}{{ t.amount | money: currency() }}
              <small>Bal {{ t.balanceAfter | money: currency() }}</small>
            </div>
          </div>
        }
      }
    }
  `,
})
export class TransactionList {
  readonly items = input.required<Transaction[]>();
  readonly currency = input.required<string>();
  readonly loading = input(false);

  protected readonly groups = computed(() => {
    const out: { label: string; items: Transaction[] }[] = [];
    for (const t of this.items()) {
      const label = dayLabel(t.createdAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(t);
      else out.push({ label, items: [t] });
    }
    return out;
  });

  protected title(t: Transaction): string {
    if (t.type === 'FUNDING') return 'Test funding';
    if (t.type === 'PAYIN') return `Top up · ${t.counterpartyName}`;
    if (t.type === 'PAYOUT') return t.description ?? 'Withdrawal';
    if (t.type === 'PAYOUT_RETURNED') return 'Withdrawal returned';
    if (t.type === 'FX') return t.direction === 'CREDIT' ? 'Currency exchange · in' : 'Currency exchange · out';
    return t.direction === 'CREDIT' ? `From ${t.counterpartyName}` : `To ${t.counterpartyName}`;
  }
}
