import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { BankService } from '../../core/bank.service';
import { SecurityEvent } from '../../core/models';
import { ThemeMode, ThemeService } from '../../core/theme.service';
import { initials } from '../../shared/format';
import { Icon, IconName } from '../../shared/icon';
import { ToastService } from '../../shared/toast';

/** Same rule as the API (PinRules): not one repeated digit and not a straight run like 123456 or 654321. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  const up = '0123456789';
  const down = '9876543210';
  return up.includes(pin) || down.includes(pin);
}

const EVENT_LABELS: Record<string, string> = {
  REGISTERED: 'Account created',
  ACCOUNT_ACTIVATED: 'Account activated',
  ACTIVATION_RESENT: 'Activation message resent',
  MOBILE_CODE_WRONG: 'Wrong SMS code entered',
  LOGIN_SUCCESS: 'Signed in',
  LOGIN_FAILED: 'Failed sign-in attempt',
  LOGIN_BLOCKED_LOCKED: 'Sign-in blocked while locked',
  ACCOUNT_LOCKED: 'Account locked',
  LOGOUT: 'Signed out',
  REFRESH_REUSE_DETECTED: 'Old session reused: all sessions signed out',
  PASSWORD_RESET_REQUESTED: 'Password reset requested',
  PASSWORD_RESET_DONE: 'Password changed',
  PIN_SET: 'Transaction PIN set',
  PIN_CHANGED: 'Transaction PIN changed',
  PIN_SET_BAD_PASSWORD: 'Wrong password while setting PIN',
  PIN_FAILED: 'Wrong transaction PIN',
  PIN_LOCKED: 'Transaction PIN locked',
  TRANSFER_SENT: 'Money sent',
};

@Component({
  selector: 'vb-settings',
  imports: [FormsModule, DatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg fade-in">
      <div class="page-head"><div><h1>Settings</h1><p class="muted">Your profile, security and appearance.</p></div></div>

      <div class="grid">
        <div class="stack">
          @if (auth.user(); as u) {
            <section class="card profile">
              <span class="avatar big">{{ initials(u.fullName) }}</span>
              <div class="grow">
                <h2>{{ u.fullName }}</h2>
                <p class="subtle">{{ u.tier }} tier</p>
              </div>
              <span class="badge" [class.badge-success]="u.status === 'ACTIVE'" [class.badge-warning]="u.status !== 'ACTIVE'">{{ u.status }}</span>
            </section>
            <section class="card">
              <dl class="rows">
                <div><dt><vb-icon name="mail" [size]="16" /> Email</dt><dd>{{ u.email }} @if (u.emailVerified) { <vb-icon name="check" [size]="14" class="ok" /> }</dd></div>
                <div><dt><vb-icon name="phone" [size]="16" /> Mobile</dt><dd>{{ u.mobile }} @if (u.mobileVerified) { <vb-icon name="check" [size]="14" class="ok" /> }</dd></div>
                <div><dt><vb-icon name="shield" [size]="16" /> Transaction PIN</dt><dd>{{ u.pinSet ? 'Set' : 'Not set' }}</dd></div>
              </dl>
            </section>
          }

          <section class="card stack" id="pin">
            <div>
              <h2>{{ auth.user()?.pinSet ? 'Change transaction PIN' : 'Set your transaction PIN' }}</h2>
              <p class="subtle">6 digits, asked for on every transfer. Saving also unlocks a locked PIN.</p>
            </div>
            <form class="stack" (ngSubmit)="savePin()" novalidate>
              <div class="pin-row">
                <div class="field">
                  <label for="newPin">New PIN</label>
                  <input id="newPin" class="input pin-input mono" name="pin" type="password" inputmode="numeric" maxlength="6"
                    autocomplete="off" placeholder="••••••" [ngModel]="pin()" (ngModelChange)="pin.set(digits($event))" />
                </div>
                <div class="field">
                  <label for="confirmPin">Confirm PIN</label>
                  <input id="confirmPin" class="input pin-input mono" name="confirm" type="password" inputmode="numeric" maxlength="6"
                    autocomplete="off" placeholder="••••••" [ngModel]="confirm()" (ngModelChange)="confirm.set(digits($event))" />
                </div>
              </div>
              <div class="field">
                <label for="pw">Your password</label>
                <input id="pw" class="input" name="password" type="password" autocomplete="current-password"
                  [ngModel]="password()" (ngModelChange)="password.set($event)" />
              </div>
              @if (pinProblem(); as p) { <span class="error-text">{{ p }}</span> }
              @if (pinError()) { <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ pinError() }}</div> }
              <button class="btn btn-primary" type="submit" [disabled]="savingPin() || !canSavePin()">
                @if (savingPin()) { <span class="spinner"></span> } Save PIN
              </button>
            </form>
          </section>
        </div>

        <div class="stack">
          <section class="card stack">
            <h2>Appearance</h2>
            <div class="segmented" role="radiogroup" aria-label="Theme">
              @for (m of modes; track m.value) {
                <button type="button" role="radio" [attr.aria-checked]="theme.mode() === m.value" [class.active]="theme.mode() === m.value"
                  (click)="theme.set(m.value)"><vb-icon [name]="m.icon" [size]="16" /> {{ m.label }}</button>
              }
            </div>
          </section>

          <section class="card flush">
            <div class="card-head"><h2>Security activity</h2></div>
            @if (events() === null) {
              <div style="padding:22px" class="stack-sm"><div class="skeleton" style="height:14px"></div><div class="skeleton" style="height:14px;width:70%"></div></div>
            } @else if (!events()!.length) {
              <div class="empty"><vb-icon name="shield" [size]="32" /><span>No activity yet</span></div>
            } @else {
              <div class="events">
                @for (e of events(); track $index) {
                  <div class="tx">
                    <span class="tx-icon" [class.warn]="isWarning(e.type)"><vb-icon [name]="isWarning(e.type) ? 'alert' : 'shield'" [size]="16" /></span>
                    <div class="grow">
                      <div class="tx-title">{{ label(e.type) }}</div>
                      <div class="tx-meta">{{ e.at | date: 'd MMM, HH:mm' }}@if (e.ip) { · {{ ipLabel(e.ip) }} }</div>
                    </div>
                  </div>
                }
              </div>
            }
          </section>

          <button class="btn btn-danger btn-lg" (click)="auth.logout()"><vb-icon name="logout" [size]="18" /> Sign out</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; align-items: start; }
    .profile { display: flex; align-items: center; gap: 16px; }
    .avatar.big { width: 56px; height: 56px; font-size: 1.1rem; }
    .rows { display: grid; margin: 0; }
    .rows > div { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; }
    .rows > div + div { border-top: 1px solid var(--border); }
    .rows dt { display: flex; align-items: center; gap: 8px; color: var(--text-2); }
    .rows dd { margin: 0; font-weight: 600; display: flex; align-items: center; gap: 6px; text-align: right; word-break: break-all; }
    .ok { color: var(--success); }
    .pin-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .events { max-height: 420px; overflow: auto; padding-bottom: 8px; }
    .tx-icon.warn { background: var(--warning-soft); color: var(--warning); }
    @media (max-width: 960px) { .grid { grid-template-columns: 1fr; } }
    @media (max-width: 480px) { .pin-row { grid-template-columns: 1fr; } }
  `,
})
export class Settings {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly bank = inject(BankService);
  private readonly toast = inject(ToastService);
  protected readonly initials = initials;

  protected readonly modes: { value: ThemeMode; label: string; icon: IconName }[] = [
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
    { value: 'system', label: 'System', icon: 'monitor' },
  ];

  protected readonly pin = signal('');
  protected readonly confirm = signal('');
  protected readonly password = signal('');
  protected readonly savingPin = signal(false);
  protected readonly pinError = signal<string | null>(null);
  protected readonly events = signal<SecurityEvent[] | null>(null);

  protected readonly pinProblem = computed(() => {
    const p = this.pin();
    const c = this.confirm();
    if (p.length === 6 && isWeakPin(p)) return 'Avoid one repeated digit or a sequence like 123456.';
    if (p.length === 6 && c.length === 6 && p !== c) return 'The two PINs do not match.';
    return null;
  });
  protected readonly canSavePin = computed(
    () => this.pin().length === 6 && this.pin() === this.confirm() && !this.pinProblem() && this.password().length > 0,
  );

  constructor() {
    this.loadEvents();
  }

  protected digits(v: string): string {
    return (v ?? '').replace(/\D/g, '');
  }

  protected label(type: string): string {
    return EVENT_LABELS[type] ?? type.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }

  protected ipLabel(ip: string): string {
    return ['127.0.0.1', '::1', '0:0:0:0:0:0:0:1'].includes(ip) ? 'this computer' : ip;
  }

  protected isWarning(type: string): boolean {
    return /FAIL|LOCK|WRONG|BAD|REUSE/.test(type);
  }

  protected savePin(): void {
    if (!this.canSavePin()) return;
    this.savingPin.set(true);
    this.pinError.set(null);
    this.bank.setPin(this.password(), this.pin()).subscribe({
      next: () => {
        this.savingPin.set(false);
        this.pin.set('');
        this.confirm.set('');
        this.password.set('');
        this.toast.show('Transaction PIN saved');
        this.auth.loadProfile().subscribe({ error: () => {} });
        this.loadEvents();
      },
      error: (e) => {
        this.savingPin.set(false);
        this.pinError.set(errorText(e));
      },
    });
  }

  private loadEvents(): void {
    this.bank.securityEvents().subscribe({ next: (e) => this.events.set(e), error: () => this.events.set([]) });
  }
}
