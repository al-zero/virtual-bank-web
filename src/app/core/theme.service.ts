import { Injectable, signal } from '@angular/core';

export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'vb.theme';

/** Light / dark / follow the system. Saved per browser and applied as `data-theme` on <html>. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly mode = signal<ThemeMode>(load());

  constructor() {
    apply(this.mode());
  }

  set(mode: ThemeMode): void {
    this.mode.set(mode);
    apply(mode);
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      /* not saved, still applied for this visit */
    }
  }
}

function load(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* ignore */
  }
  return 'system';
}

function apply(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}
