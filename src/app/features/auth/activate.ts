import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorText, toApiError } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { extractToken } from '../../shared/format';
import { Icon } from '../../shared/icon';

type Step = 'todo' | 'busy' | 'done';

/**
 * Both checks are needed before the account becomes ACTIVE: the email link and the 6-digit SMS code.
 * In development both are printed in the API log (ConsoleNotificationSender).
 */
@Component({
  selector: 'vb-activate',
  imports: [FormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg">
      <div class="stack-sm">
        <h1>Activate your account</h1>
        <p class="muted">Confirm your email and your phone. You can do them in any order.</p>
      </div>

      @if (isNew()) {
        <div class="alert alert-success"><vb-icon name="check" [size]="18" />Account created. Check your email and SMS.</div>
      }

      <div class="field">
        <label for="email">Email you registered with</label>
        <input id="email" class="input" type="email" [(ngModel)]="emailValue" autocomplete="email" />
      </div>

      <section class="step" [class.done]="emailStep() === 'done'">
        <div class="step-head">
          <span class="step-dot">@if (emailStep() === 'done') { <vb-icon name="check" [size]="16" /> } @else { 1 }</span>
          <div class="grow"><h3>Email</h3><p class="subtle">Paste the link from the email, or just its token.</p></div>
        </div>
        @if (emailStep() !== 'done') {
          <div class="row">
            <input class="input grow" [(ngModel)]="emailToken" placeholder="https://…/verify-email?token=…" aria-label="Email link or token" />
            <button class="btn btn-primary" (click)="verifyEmail()" [disabled]="emailStep() === 'busy' || !emailToken.trim()">
              @if (emailStep() === 'busy') { <span class="spinner"></span> } Verify
            </button>
          </div>
          <button class="btn btn-ghost btn-sm resend" (click)="resend('EMAIL')" [disabled]="!emailValue">Resend email</button>
        } @else {
          <p class="ok">Email confirmed</p>
        }
      </section>

      <section class="step" [class.done]="mobileStep() === 'done'">
        <div class="step-head">
          <span class="step-dot">@if (mobileStep() === 'done') { <vb-icon name="check" [size]="16" /> } @else { 2 }</span>
          <div class="grow"><h3>Mobile</h3><p class="subtle">Enter the 6-digit code from the SMS.</p></div>
        </div>
        @if (mobileStep() !== 'done') {
          <div class="row">
            <input class="input grow mono" [(ngModel)]="code" inputmode="numeric" maxlength="6" placeholder="123456"
              autocomplete="one-time-code" aria-label="SMS code" />
            <button class="btn btn-primary" (click)="verifyMobile()" [disabled]="mobileStep() === 'busy' || code.length !== 6 || !emailValue">
              @if (mobileStep() === 'busy') { <span class="spinner"></span> } Verify
            </button>
          </div>
          <button class="btn btn-ghost btn-sm resend" (click)="resend('MOBILE')" [disabled]="!emailValue">Resend SMS</button>
        } @else {
          <p class="ok">Mobile confirmed</p>
        }
      </section>

      @if (message(); as m) {
        <div class="alert" [class.alert-error]="m.error" [class.alert-success]="!m.error">
          <vb-icon [name]="m.error ? 'alert' : 'check'" [size]="18" />{{ m.text }}
        </div>
      }

      @if (emailStep() === 'done' && mobileStep() === 'done') {
        <a class="btn btn-primary btn-lg btn-block" routerLink="/login">You're all set. Sign in</a>
      } @else {
        <p class="muted" style="text-align:center">Already activated? <a routerLink="/login">Sign in</a></p>
      }
    </div>
  `,
  styles: `
    .step { display: grid; gap: 12px; padding: 18px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
    .step.done { border-color: color-mix(in srgb, var(--success) 40%, transparent); background: var(--success-soft); }
    .step-head { display: flex; gap: 12px; align-items: flex-start; }
    .step-dot { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; flex: none;
      background: var(--primary-soft); color: var(--primary); font-weight: 700; font-size: .8125rem; }
    .done .step-dot { background: var(--success); color: #fff; }
    .ok { color: var(--success); font-weight: 600; font-size: .875rem; }
    .resend { justify-self: start; }
  `,
})
export class Activate implements OnInit {
  private readonly auth = inject(AuthService);

  readonly email = input<string>();
  readonly token = input<string>();
  readonly new = input<string>();

  protected emailValue = '';
  protected emailToken = '';
  protected code = '';
  protected readonly emailStep = signal<Step>('todo');
  protected readonly mobileStep = signal<Step>('todo');
  protected readonly message = signal<{ text: string; error: boolean } | null>(null);
  protected readonly isNew = () => !!this.new();

  ngOnInit(): void {
    this.emailValue = this.email() ?? '';
    const t = this.token();
    if (t) {
      this.emailToken = t;
      this.verifyEmail();
    }
  }

  protected verifyEmail(): void {
    const token = extractToken(this.emailToken);
    if (!token) return;
    this.emailStep.set('busy');
    this.message.set(null);
    this.auth.verifyEmail(token).subscribe({
      next: () => this.emailStep.set('done'),
      error: (err) => {
        this.emailStep.set('todo');
        this.message.set({ text: errorText(err), error: true });
      },
    });
  }

  protected verifyMobile(): void {
    this.mobileStep.set('busy');
    this.message.set(null);
    this.auth.verifyMobile(this.emailValue.trim(), this.code.trim()).subscribe({
      next: () => this.mobileStep.set('done'),
      error: (err) => {
        this.mobileStep.set('todo');
        const e = toApiError(err);
        this.message.set({
          text: e.code === 'INVALID_OR_EXPIRED_TOKEN' ? 'That code is wrong or has expired. Check it, or send a new one.' : errorText(e),
          error: true,
        });
      },
    });
  }

  protected resend(channel: 'EMAIL' | 'MOBILE'): void {
    this.message.set(null);
    this.auth.resendActivation(this.emailValue.trim(), channel).subscribe({
      next: () => this.message.set({ text: channel === 'EMAIL' ? 'A new email is on its way.' : 'A new SMS code is on its way.', error: false }),
      error: (err) => this.message.set({ text: errorText(err), error: true }),
    });
  }
}
