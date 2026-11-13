import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { extractToken } from '../../shared/format';
import { Icon } from '../../shared/icon';
import { PASSWORD_PATTERN } from './register';

@Component({
  selector: 'vb-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg">
      <a routerLink="/login" class="row subtle"><vb-icon name="back" [size]="16" /> Back to sign in</a>
      <div class="stack-sm">
        <h1>Reset your password</h1>
        <p class="muted">Enter your email and we'll send you a reset link.</p>
      </div>
      @if (sent()) {
        <div class="alert alert-success">
          <vb-icon name="mail" [size]="18" />
          <span>If an account exists for that email, a reset link is on its way. It works for 30 minutes.</span>
        </div>
        <a class="btn btn-primary btn-lg btn-block" routerLink="/reset-password">I have the link</a>
      } @else {
        @if (error()) {
          <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
        }
        <form class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="email">Email</label>
            <div class="input-wrap">
              <vb-icon name="mail" [size]="18" />
              <input id="email" class="input" type="email" formControlName="email" autocomplete="email" placeholder="you@example.com" />
            </div>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="busy() || form.invalid">
            @if (busy()) { <span class="spinner"></span> } Send reset link
          </button>
        </form>
      }
    </div>
  `,
})
export class ForgotPassword {
  private readonly auth = inject(AuthService);
  protected readonly form = inject(NonNullableFormBuilder).group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.busy.set(true);
    this.error.set(null);
    this.auth.forgotPassword(this.form.getRawValue().email.trim()).subscribe({
      next: () => this.sent.set(true),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorText(err));
      },
    });
  }
}

/** Reached from the email link (`/reset-password?token=…` when PUBLIC_BASE_URL points at this app) or by pasting it. */
@Component({
  selector: 'vb-reset-password',
  imports: [ReactiveFormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg">
      <a routerLink="/login" class="row subtle"><vb-icon name="back" [size]="16" /> Back to sign in</a>
      <div class="stack-sm">
        <h1>Choose a new password</h1>
        <p class="muted">Resetting also unlocks your account and signs out every other device.</p>
      </div>
      @if (done()) {
        <div class="alert alert-success"><vb-icon name="check" [size]="18" />Password changed. Sign in with your new password.</div>
        <a class="btn btn-primary btn-lg btn-block" routerLink="/login">Sign in</a>
      } @else {
        @if (error()) {
          <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
        }
        <form class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (!fromLink()) {
            <div class="field">
              <label for="token">Reset link or token</label>
              <input id="token" class="input" formControlName="token" placeholder="Paste the link from the email" />
            </div>
          }
          <div class="field">
            <label for="password">New password</label>
            <div class="input-wrap">
              <vb-icon name="lock" [size]="18" />
              <input id="password" class="input" type="password" formControlName="newPassword" autocomplete="new-password" />
            </div>
            <span class="hint">8–72 characters with at least one letter and one number.</span>
          </div>
          <div class="field">
            <label for="confirm">Confirm new password</label>
            <div class="input-wrap">
              <vb-icon name="lock" [size]="18" />
              <input id="confirm" class="input" type="password" formControlName="confirm" autocomplete="new-password" />
            </div>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="busy()">
            @if (busy()) { <span class="spinner"></span> } Save new password
          </button>
        </form>
      }
    </div>
  `,
})
export class ResetPassword implements OnInit {
  private readonly auth = inject(AuthService);
  readonly token = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    token: ['', Validators.required],
    newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72), Validators.pattern(PASSWORD_PATTERN)]],
    confirm: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly fromLink = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const t = this.token();
    if (t) {
      this.form.controls.token.setValue(t);
      this.fromLink.set(true);
    }
  }

  protected submit(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(
        !v.token ? 'Paste the reset link from the email.' : 'Use 8–72 characters with at least one letter and one number.',
      );
      return;
    }
    if (v.newPassword !== v.confirm) {
      this.error.set('The two passwords do not match.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.auth.resetPassword(extractToken(v.token), v.newPassword).subscribe({
      next: () => this.done.set(true),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorText(err));
      },
    });
  }
}
