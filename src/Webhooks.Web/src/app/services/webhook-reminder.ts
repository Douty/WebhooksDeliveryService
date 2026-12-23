import { computed, inject, Injectable, signal } from '@angular/core';
import { WebhookStore } from './webhook-store';

@Injectable({ providedIn: 'root' })
export class WebhookReminder {
  private readonly webhooks = inject(WebhookStore);
  private readonly shown = signal(false);
  private readonly open = signal(false);
  private pendingAction: (() => void) | null = null;

  readonly visible = computed(() => this.open() && !this.webhooks.items().length);

  remindBefore(action: () => void): void {
    if (this.shown() || this.webhooks.items().length) {
      action();
      return;
    }
    this.pendingAction = action;
    this.shown.set(true);
    this.open.set(true);
  }

  dismiss(): void {
    this.open.set(false);
    const action = this.pendingAction;
    this.pendingAction = null;
    action?.();
  }
}
