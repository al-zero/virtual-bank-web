import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { API } from './models';
import { TokenStore } from './token-store';

/**
 * Adds the Bearer token to API calls (not /auth/*). On a 401 it refreshes once and retries;
 * if the refresh itself is rejected the session is over and the user goes back to sign-in.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API) || req.url.startsWith(`${API}/auth/`)) return next(req);

  const auth = inject(AuthService);
  const tokens = inject(TokenStore);
  const withToken = (r: HttpRequest<unknown>, token: string | null) =>
    token ? r.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : r;

  return next(withToken(req, tokens.accessToken)).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);
      if (!tokens.refreshToken) {
        auth.sessionExpired();
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        catchError((refreshErr: unknown) => {
          // 400/401 = refresh token rejected. A network error keeps the tokens for a later retry.
          if (refreshErr instanceof HttpErrorResponse && (refreshErr.status === 400 || refreshErr.status === 401)) {
            auth.sessionExpired();
          }
          return throwError(() => err);
        }),
        switchMap((token) => next(withToken(req, token))),
      );
    }),
  );
};
