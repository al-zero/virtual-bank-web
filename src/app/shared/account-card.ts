import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Account } from '../core/models';
import { AccountNumberPipe, MoneyPipe } from './format';
import { Icon } from './icon';
import { ToastService, copyText } from './toast';

/** The gradient balance card. `hidden` blurs the amount for screen-sharing. */
@Component({
  selector: 'vb-account-card',
  imports: [MoneyPipe, AccountNumberPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="acct" [class.alt]="account().currency !== 'USD'">
      <div class="row-between">
        <span class="chip">{{ account().currency }} account</span>
        <span class="status" [class.ok]="account().status === 'ACTIVE'">{{ statusLabel() }}</span>
      </div>
      <div class="stack-sm">
        <span class="lbl">Available balance</span>
        <span class="bal num" [class.hidden]="hidden()">{{ account().balance | money: account().currency }}</span>
      </div>
      <div class="row-between">
        <span class="mono num">{{ account().accountNumber | acct }}</span>
        <button type="button" class="copy" (click)="copy($event)" aria-label="Copy account number">
          <vb-icon name="copy" [size]="16" />
        </button>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .acct {
      position: relative; overflow: hidden; display: grid; gap: 22px; padding: 22px 24px; min-height: 190px;
      border-radius: 22px; color: #fff; background: var(--brand-gradient); box-shadow: var(--shadow-lg);
    }
    .acct.alt { background: linear-gradient(135deg, #052e2b 0%, #0f766e 55%, #34d399 100%); }
    .acct::before, .acct::after {
      content: ''; position: absolute; border-radius: 50%; pointer-events: none;
      background: radial-gradient(circle, rgb(255 255 255 / .22), transparent 70%);
    }
    .acct::before { width: 260px; height: 260px; right: -80px; top: -110px; }
    .acct::after { width: 180px; height: 180px; left: -60px; bottom: -110px; opacity: .6; }
    .acct > * { position: relative; }
    .chip { padding: 3px 10px; border-radius: 999px; background: rgb(255 255 255 / .18); font-size: .75rem; font-weight: 700; }
    .status { font-size: .75rem; font-weight: 600; opacity: .85; }
    .status.ok::before { content: '● '; color: var(--brand-mint); }
    .lbl { font-size: .8125rem; opacity: .75; }
    .bal { font-size: 2.1rem; font-weight: 800; letter-spacing: -0.035em; line-height: 1; transition: filter .2s; }
    .bal.hidden { filter: blur(10px); user-select: none; }
    .mono { opacity: .9; font-size: .9375rem; }
    .copy {
      display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; border: 0; cursor: pointer;
      background: rgb(255 255 255 / .16); color: #fff;
    }
    .copy:hover { background: rgb(255 255 255 / .28); }
  `,
})
export class AccountCard {
  private readonly toast = inject(ToastService);
  readonly account = input.required<Account>();
  readonly hidden = input(false);

  protected statusLabel(): string {
    const s = this.account().status;
    return s === 'ACTIVE' ? 'Active' : s === 'PENDING' ? 'Pending activation' : 'Frozen';
  }

  protected copy(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    void copyText(this.toast, this.account().accountNumber, 'Account number copied');
  }
}
