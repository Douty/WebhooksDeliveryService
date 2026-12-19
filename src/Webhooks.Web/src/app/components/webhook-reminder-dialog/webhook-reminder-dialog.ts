import {
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { WEBHOOK_EVENTS } from '../../data/webhook-events';
import { CursorShine } from '../../directives/cursor-shine';
import { WebhookReminder } from '../../services/webhook-reminder';
import { WebhookStore } from '../../services/webhook-store';
import { apiErrorMessage } from '../../utils/api-error-message';
import { GlassContainer } from '../glass-container/glass-container';

export const DEFAULT_WEBHOOK_NAME = 'My webhook';

@Component({
  imports: [CursorShine, GlassContainer],
  selector: 'app-webhook-reminder-dialog',
  styleUrl: './webhook-reminder-dialog.scss',
  templateUrl: './webhook-reminder-dialog.html',
})
export class WebhookReminderDialog {
  protected readonly reminder = inject(WebhookReminder);
  protected readonly creating = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly webhooks = inject(WebhookStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.reminder.visible() && !dialog.open) {
        dialog.showModal();
      } else if (!this.reminder.visible() && !this.creating() && !this.error() && dialog.open) {
        dialog.close();
      }
    });
  }

  protected createForMe(): void {
    if (this.creating()) {
      return;
    }
    this.creating.set(true);
    this.error.set(null);

    this.webhooks
      .create(
        DEFAULT_WEBHOOK_NAME,
        WEBHOOK_EVENTS.map((option) => option.type),
      )
      .pipe(
        switchMap(({ webhook, secret }) => this.webhooks.saveReceiverSecret(webhook, secret)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.close();
        },
        error: (error) => {
          this.creating.set(false);
          this.error.set(apiErrorMessage(error, "Couldn't create the webhook."));
        },
      });
  }

  protected close(): void {
    if (!this.creating()) {
      this.dialog().nativeElement.close();
    }
  }

  protected closeOnBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) {
      this.close();
    }
  }
}
