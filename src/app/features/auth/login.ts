import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toApiError, errorText } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'vb-login',
  imports: [ReactiveFormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg">
      <div class="stack-sm">
        <h1>Welcome back</h1>
        <p class="muted">Sign in to your Virtual Bank account.</p>
      </div>

      @if (expired()) {
        <div class="alert alert-warning"><vb-icon name="info" [size]="18" />Your session ended. Please sign in again.</div>
      }
      @if (lockedFor() > 0) {
        <div class="alert alert-error">
          <vb-icon name="lock" [size]="18" />
          <span>Too many wrong attempts. Try again in <b class="num">{{ countdown() }}</b>, or
            <a routerLink="/forgot-password">reset your password</a> to unlock now.</span>
        </div>
      } @else if (notActivated()) {
        <div class="alert alert-warning">
          <vb-icon name="mail" [size]="18" />
          <span>Your account isn't activated yet.
            <a [routerLink]="['/activate']" [queryParams]="{ email: form.controls.email.value }">Finish activation</a></span>
        </div>
      } @else if (error()) {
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
        <div class="field">
          <div class="row-between">
            <label for="password" class="label">Password</label>
            <a routerLink="/forgot-password" class="subtle">Forgot password?</a>
          </div>
          <div class="input-wrap">
            <vb-icon name="lock" [size]="18" />
            <input id="password" class="input" [type]="show() ? 'text' : 'password'" formControlName="password"
              autocomplete="current-password" placeholder="••••••••" />
            <button type="button" class="btn btn-ghost btn-icon btn-sm trail" (click)="show.set(!show())"
              [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
              <vb-icon [name]="show() ? 'eyeOff' : 'eye'" [size]="18" />
            </button>
          </div>
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="busy() || lockedFor() > 0">
          @if (busy()) { <span class="spinner"></span> } Sign in
        </button>
      </form>

      <p class="muted" style="text-align:center">New to Virtual Bank? <a routerLink="/register">Create an account</a></p>
    </div>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Route query params (withComponentInputBinding). */
  readonly next = input<string>();
  readonly expired = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly show = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notActivated = signal(false);
  protected readonly lockedFor = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  protected countdown(): string {
    const s = this.lockedFor();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Enter your email and password.');
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.notActivated.set(false);
    this.auth.login(email.trim(), password).subscribe({
      next: () => {
        const next = this.next();
        void this.router.navigateByUrl(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
      },
      error: (err) => {
        this.busy.set(false);
        const e = toApiError(err);
        if (e.status === 423) return this.startLock(e.detailNumber('retryAfterSeconds') ?? 900);
        if (e.code === 'ACCOUNT_NOT_ACTIVATED') return this.notActivated.set(true);
        this.error.set(errorText(e));
      },
    });
  }

  private startLock(seconds: number): void {
    this.stopTimer();
    this.lockedFor.set(Math.ceil(seconds));
    this.timer = setInterval(() => {
      this.lockedFor.update((s) => s - 1);
      if (this.lockedFor() <= 0) this.stopTimer();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
