import { Injectable } from '@angular/core';

const ACCESS = 'vb.accessToken';
const REFRESH = 'vb.refreshToken';

/**
 * Keeps the tokens in localStorage so a page reload stays signed in.
 * Trade-off: any script on this origin can read them, so keep third-party scripts off the page.
 * The safer option for production is an httpOnly refresh cookie, which needs an API change.
 */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  get accessToken(): string | null {
    return read(ACCESS);
  }

  get refreshToken(): string | null {
    return read(REFRESH);
  }

  save(accessToken: string, refreshToken: string): void {
    write(ACCESS, accessToken);
    write(REFRESH, refreshToken);
  }

  clear(): void {
    write(ACCESS, null);
    write(REFRESH, null);
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the session simply won't survive a reload */
  }
}
