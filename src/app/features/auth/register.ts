import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorText } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { Icon } from '../../shared/icon';

/** Mirrors the API's RegisterRequest validation, so most mistakes are caught before sending. */
export const MOBILE_PATTERN = /^\+[1-9]\d{7,14}$/;
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;

@Component({
  selector: 'vb-register',
  imports: [ReactiveFormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-lg">
      <div class="stack-sm">
        <h1>Open your account</h1>
        <p class="muted">It takes a minute. We'll send a link to your email and a code to your phone.</p>
      </div>

      @if (error()) {
        <div class="alert alert-error"><vb-icon name="alert" [size]="18" />{{ error() }}</div>
      }

      <form class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="fullName">Full name</label>
          <div class="input-wrap">
            <vb-icon name="user" [size]="18" />
            <input id="fullName" class="input" formControlName="fullName" autocomplete="name" placeholder="Tariro Chikwanha" />
          </div>
        </div>
        <div class="field">
          <label for="email">Email</label>
          <div class="input-wrap">
            <vb-icon name="mail" [size]="18" />
            <input id="email" class="input" type="email" formControlName="email" autocomplete="email" placeholder="you@example.com" />
          </div>
          @if (form.controls.email.touched && form.controls.email.invalid) {
            <span class="error-text">Enter a valid email address.</span>
          }
        </div>
        <div class="field">
          <label for="mobile">Mobile number</label>
          <div class="input-wrap">
            <vb-icon name="phone" [size]="18" />
            <input id="mobile" class="input" type="tel" formControlName="mobile" autocomplete="tel" placeholder="+263771234567" />
          </div>
          @if (form.controls.mobile.touched && form.controls.mobile.invalid) {
            <span class="error-text">Use international format, e.g. +263771234567.</span>
          } @else {
            <span class="hint">International format with country code.</span>
          }
        </div>
        <div class="field">
          <label for="password">Password</label>
          <div class="input-wrap">
            <vb-icon name="lock" [size]="18" />
            <input id="password" class="input" [type]="show() ? 'text' : 'password'" formControlName="password"
              autocomplete="new-password" placeholder="At least 8 characters" />
            <button type="button" class="btn btn-ghost btn-icon btn-sm trail" (click)="show.set(!show())"
              [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
              <vb-icon [name]="show() ? 'eyeOff' : 'eye'" [size]="18" />
            </button>
          </div>
          <div class="strength" [attr.data-level]="strength()"><span></span><span></span><span></span></div>
          <span class="hint">8–72 characters with at least one letter and one number.</span>
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit" [disabled]="busy()">
          @if (busy()) { <span class="spinner"></span> } Create account
        </button>
      </form>

      <p class="muted" style="text-align:center">Already have an account? <a routerLink="/login">Sign in</a></p>
    </div>
  `,
  styles: `
    .strength { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 4px; }
    .strength span { height: 4px; border-radius: 4px; background: var(--surface-3); transition: background .2s; }
    .strength[data-level='1'] span:nth-child(1) { background: var(--danger); }
    .strength[data-level='2'] span:nth-child(-n+2) { background: var(--warning); }
    .strength[data-level='3'] span { background: var(--success); }
  `,
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    fullName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    mobile: ['', [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72), Validators.pattern(PASSWORD_PATTERN)]],
  });
  protected readonly busy = signal(false);
  protected readonly show = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  protected readonly strength = computed(() => {
    const p = this.password();
    if (!p) return 0;
    if (p.length < 8 || !PASSWORD_PATTERN.test(p)) return 1;
    return p.length >= 12 && /[^A-Za-z0-9]/.test(p) ? 3 : 2;
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Check the highlighted fields.');
      return;
    }
    const v = this.form.getRawValue();
    const body = { ...v, fullName: v.fullName.trim(), email: v.email.trim(), mobile: v.mobile.replace(/\s/g, '') };
    this.busy.set(true);
    this.error.set(null);
    this.auth.register(body).subscribe({
      next: () => void this.router.navigate(['/activate'], { queryParams: { email: body.email, new: 1 } }),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorText(err));
      },
    });
  }
}
