import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { ThemeService } from '../../core/theme.service';
import { MoneyPipe, initials } from '../../shared/format';
import { Icon, IconName, Logo } from '../../shared/icon';

interface NavItem {
  path: string;
  label: string;
  icon: IconName;
  exact?: boolean;
}

/** Signed-in frame: sidebar on desktop, bottom tab bar on phones. */
@Component({
  selector: 'vb-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shell">
      <aside class="sidebar">
        <a routerLink="/" class="brand"><vb-logo [size]="34" /></a>
        <nav class="nav">
          @for (n of sideNav(); track n.path) {
            <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }">
              <vb-icon [name]="n.icon" [size]="20" /> {{ n.label }}
            </a>
          }
        </nav>

        @if (bank.accounts(); as accounts) {
          <div class="side-accounts">
            <div class="side-label">Accounts</div>
            @for (a of accounts; track a.accountNumber) {
              <a class="side-acct" [routerLink]="['/accounts', a.accountNumber]" routerLinkActive="active">
                <span class="ccy">{{ a.currency }}</span>
                <span class="grow num">{{ a.balance | money: a.currency }}</span>
              </a>
            }
          </div>
        }

        <div class="side-foot">
          <a routerLink="/settings" class="me">
            <span class="avatar">{{ userInitials() }}</span>
            <span class="grow">
              <b>{{ auth.user()?.fullName }}</b>
              <small>{{ auth.user()?.email }}</small>
            </span>
          </a>
          <button class="btn btn-ghost btn-icon" (click)="toggleTheme()" aria-label="Toggle theme">
            <vb-icon [name]="isDark() ? 'sun' : 'moon'" [size]="18" />
          </button>
          <button class="btn btn-ghost btn-icon" (click)="auth.logout()" aria-label="Sign out">
            <vb-icon name="logout" [size]="18" />
          </button>
        </div>
      </aside>

      <header class="topbar">
        <vb-logo [size]="30" />
        <div class="row">
          <button class="btn btn-ghost btn-icon" (click)="toggleTheme()" aria-label="Toggle theme">
            <vb-icon [name]="isDark() ? 'sun' : 'moon'" [size]="18" />
          </button>
          <a routerLink="/settings" class="avatar" aria-label="Settings">{{ userInitials() }}</a>
        </div>
      </header>

      <main class="content">
        <router-outlet />
      </main>

      <nav class="tabbar">
        @for (n of nav; track n.path) {
          <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }">
            <vb-icon [name]="n.icon" [size]="22" /><span>{{ n.label }}</span>
          </a>
        }
      </nav>
    </div>
  `,
  styles: `
    .shell { min-height: 100dvh; display: grid; grid-template-columns: 264px minmax(0, 1fr); }
    .sidebar {
      position: sticky; top: 0; height: 100dvh; display: flex; flex-direction: column; gap: 28px;
      padding: 22px 16px; border-right: 1px solid var(--border); background: var(--bg-elevated);
    }
    .brand { padding: 4px 10px; color: var(--text); text-decoration: none; }
    .nav { display: grid; gap: 4px; }
    .nav a, .side-acct {
      display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px;
      color: var(--text-2); font-weight: 550; text-decoration: none;
    }
    .nav a:hover, .side-acct:hover { background: var(--surface-2); color: var(--text); }
    .nav a.active { background: var(--primary-soft); color: var(--primary); }
    .side-accounts { display: grid; gap: 2px; }
    .side-label { padding: 0 12px 6px; font-size: .75rem; font-weight: 600; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; }
    .side-acct { font-size: .875rem; }
    .side-acct.active { background: var(--surface-2); color: var(--text); }
    .ccy { font-size: .6875rem; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: var(--surface-3); color: var(--text-2); }
    .side-foot { margin-top: auto; display: flex; align-items: center; gap: 4px; padding-top: 16px; border-top: 1px solid var(--border); }
    .me { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; color: var(--text); text-decoration: none; padding: 6px; border-radius: 12px; }
    .me:hover { background: var(--surface-2); }
    .me b, .me small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .me b { font-size: .875rem; }
    .me small { font-size: .75rem; color: var(--text-3); }
    .avatar { width: 36px; height: 36px; font-size: .8125rem; text-decoration: none !important; }
    .content { padding: 36px clamp(16px, 4vw, 48px) 64px; max-width: 1180px; width: 100%; }
    .topbar, .tabbar { display: none; }

    @media (max-width: 860px) {
      .shell { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
      .sidebar { display: none; }
      .topbar {
        display: flex; align-items: center; justify-content: space-between; position: sticky; top: 0; z-index: 10;
        padding: 12px 16px; background: color-mix(in srgb, var(--bg) 85%, transparent); backdrop-filter: blur(12px);
        border-bottom: 1px solid var(--border);
      }
      .content { padding: 20px 16px 110px; }
      .tabbar {
        display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
        padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); background: color-mix(in srgb, var(--bg-elevated) 92%, transparent);
        backdrop-filter: blur(14px); border-top: 1px solid var(--border);
      }
      .tabbar a { display: grid; justify-items: center; gap: 2px; padding: 6px; border-radius: 12px; color: var(--text-3); font-size: .6875rem; font-weight: 600; text-decoration: none; }
      .tabbar a.active { color: var(--primary); }
    }
  `,
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly bank = inject(BankService);
  private readonly theme = inject(ThemeService);

  protected readonly nav: NavItem[] = [
    { path: '/', label: 'Home', icon: 'home', exact: true },
    { path: '/send', label: 'Send', icon: 'send' },
    { path: '/add-money', label: 'Add money', icon: 'coins' },
    { path: '/accounts', label: 'Accounts', icon: 'wallet', exact: true },
    { path: '/settings', label: 'Settings', icon: 'settings' },
  ];

  /** Operators also get their views in the sidebar (not in the phone tab bar, which has no room). */
  protected readonly sideNav = computed<NavItem[]>(() => {
    // Withdraw sits next to Add money in the sidebar; the phone tab bar has no room, so it is on the dashboard there.
    const items = [...this.nav];
    items.splice(3, 0, { path: '/withdraw', label: 'Withdraw', icon: 'up' }, { path: '/move', label: 'Move money', icon: 'swap' }, { path: '/convert', label: 'Convert', icon: 'refresh' });
    if (this.auth.user()?.operator) items.push({ path: '/operations/paypal', label: 'PayPal account', icon: 'shield' });
    return items;
  });

  protected readonly userInitials = computed(() => initials(this.auth.user()?.fullName));

  protected isDark(): boolean {
    const m = this.theme.mode();
    return m === 'dark' || (m === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  }

  protected toggleTheme(): void {
    this.theme.set(this.isDark() ? 'light' : 'dark');
  }

  constructor() {
    if (!this.bank.accounts()) this.bank.loadAccounts().subscribe({ error: () => {} });
  }
}
