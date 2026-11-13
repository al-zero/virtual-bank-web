import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { Icon } from './icon';

interface Toast {
  id: number;
  text: string;
}

/** Short confirmation messages ("Copied", "PIN saved"). */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private next = 1;

  show(text: string, ms = 2600): void {
    const id = this.next++;
    this.toasts.update((t) => [...t, { id, text }]);
    setTimeout(() => this.toasts.update((t) => t.filter((x) => x.id !== id)), ms);
  }
}

@Component({
  selector: 'vb-toasts',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-host" role="status" aria-live="polite">
      @for (t of service.toasts(); track t.id) {
        <div class="toast"><vb-icon name="check" [size]="18" />{{ t.text }}</div>
      }
    </div>
  `,
})
export class Toasts {
  protected readonly service = inject(ToastService);
}

/** Copies text and confirms with a toast. */
export async function copyText(toast: ToastService, text: string, label = 'Copied'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.show(label);
  } catch {
    toast.show('Could not copy');
  }
}
