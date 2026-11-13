import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { TokenStore } from './token-store';

@Component({ template: '' })
class Blank {}

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let tokens: TokenStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'login', component: Blank }]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenStore);
    tokens.save('old-access', 'refresh-1');
  });

  afterEach(() => ctrl.verify());

  it('adds the bearer token, but not on /auth calls', () => {
    http.get('/api/v1/me').subscribe();
    expect(ctrl.expectOne('/api/v1/me').request.headers.get('Authorization')).toBe('Bearer old-access');
    http.post('/api/v1/auth/login', {}).subscribe();
    expect(ctrl.expectOne('/api/v1/auth/login').request.headers.has('Authorization')).toBe(false);
  });

  it('refreshes once for parallel 401s and retries both with the new token', () => {
    const results: unknown[] = [];
    http.get('/api/v1/me').subscribe((r) => results.push(r));
    http.get('/api/v1/accounts').subscribe((r) => results.push(r));

    ctrl.expectOne('/api/v1/me').flush({ code: 'UNAUTHORIZED' }, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne('/api/v1/accounts').flush({ code: 'UNAUTHORIZED' }, { status: 401, statusText: 'Unauthorized' });

    const refresh = ctrl.match('/api/v1/auth/refresh');
    expect(refresh.length).toBe(1);
    expect(refresh[0].request.body).toEqual({ refreshToken: 'refresh-1' });
    refresh[0].flush({ accessToken: 'new-access', refreshToken: 'refresh-2', expiresInSeconds: 900, tokenType: 'Bearer' });

    const retryMe = ctrl.expectOne('/api/v1/me');
    const retryAcc = ctrl.expectOne('/api/v1/accounts');
    expect(retryMe.request.headers.get('Authorization')).toBe('Bearer new-access');
    retryMe.flush({ ok: 1 });
    retryAcc.flush([]);
    expect(results.length).toBe(2);
    expect(tokens.refreshToken).toBe('refresh-2');
  });

  it('ends the session when the refresh token is rejected', () => {
    let failed = false;
    http.get('/api/v1/me').subscribe({ error: () => (failed = true) });
    ctrl.expectOne('/api/v1/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne('/api/v1/auth/refresh').flush({ code: 'INVALID_REFRESH_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(tokens.refreshToken).toBeNull();
  });
});
