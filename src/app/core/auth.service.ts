import { HttpBackend, HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, firstValueFrom, map, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { BankService } from './bank.service';
import { API, Profile, TokenResponse } from './models';
import { TokenStore } from './token-store';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  /** Skips the interceptors, so the refresh call can never trigger another refresh. */
  private readonly bare = new HttpClient(inject(HttpBackend));
  private readonly tokens = inject(TokenStore);
  private readonly router = inject(Router);
  private readonly bank = inject(BankService);

  private readonly _user = signal<Profile | null>(null);
  readonly user = this._user.asReadonly();
  readonly signedIn = computed(() => this._user() !== null);

  private refresh$: Observable<string> | null = null;

  // ---- sign up and activation ----

  register(body: { fullName: string; email: string; mobile: string; password: string }) {
    return this.http.post<{ userId: number; status: string; message: string }>(`${API}/auth/register`, body);
  }

  verifyEmail(token: string) {
    return this.http.get(`${API}/auth/verify-email`, { params: new HttpParams().set('token', token) });
  }

  verifyMobile(email: string, code: string) {
    return this.http.post(`${API}/auth/verify-mobile`, { email, code });
  }

  resendActivation(email: string, channel: 'EMAIL' | 'MOBILE') {
    return this.http.post(`${API}/auth/resend-activation`, { email, channel });
  }

  forgotPassword(email: string) {
    return this.http.post(`${API}/auth/forgot-password`, { email });
  }

  resetPassword(token: string, newPassword: string) {
    return this.http.post(`${API}/auth/reset-password`, { token, newPassword });
  }

  // ---- session ----

  login(email: string, password: string): Observable<Profile> {
    return this.http.post<TokenResponse>(`${API}/auth/login`, { email, password }).pipe(
      tap((t) => this.tokens.save(t.accessToken, t.refreshToken)),
      switchMap(() => this.loadProfile()),
    );
  }

  loadProfile(): Observable<Profile> {
    return this.http.get<Profile>(`${API}/me`).pipe(tap((p) => this._user.set(p)));
  }

  /** At start-up: if a refresh token is stored, try to pick the session back up. Never throws. */
  async restore(): Promise<void> {
    if (!this.tokens.refreshToken) return;
    try {
      await firstValueFrom(this.loadProfile());
    } catch {
      // Network errors keep the tokens so a reload can try again; a dead session was cleared by the interceptor.
    }
  }

  /** Swaps the refresh token for new tokens. Concurrent callers share one request. */
  refresh(): Observable<string> {
    const refreshToken = this.tokens.refreshToken;
    if (!refreshToken) return throwError(() => new Error('No refresh token'));
    this.refresh$ ??= this.bare.post<TokenResponse>(`${API}/auth/refresh`, { refreshToken }).pipe(
      tap((t) => this.tokens.save(t.accessToken, t.refreshToken)),
      map((t) => t.accessToken),
      finalize(() => (this.refresh$ = null)),
      shareReplay(1),
    );
    return this.refresh$;
  }

  async logout(): Promise<void> {
    const refreshToken = this.tokens.refreshToken;
    this.endSession();
    if (refreshToken) {
      // Best effort: the device forgets the tokens whatever the server says.
      this.bare.post(`${API}/auth/logout`, { refreshToken }).subscribe({ error: () => {} });
    }
    await this.router.navigateByUrl('/login');
  }

  /** Called when the refresh token is rejected. */
  sessionExpired(): void {
    const wasSignedIn = this._user() !== null;
    this.endSession();
    void this.router.navigate(['/login'], { queryParams: wasSignedIn ? { expired: 1 } : {} });
  }

  private endSession(): void {
    this.tokens.clear();
    this._user.set(null);
    this.bank.clear();
  }
}
