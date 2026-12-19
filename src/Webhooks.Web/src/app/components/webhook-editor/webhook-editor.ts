import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WEBHOOK_EVENTS } from '../../data/webhook-events';
import { CursorShine } from '../../directives/cursor-shine';
import { MAX_WEBHOOK_NAME_LENGTH, WebhookStore } from '../../services/webhook-store';
import { apiErrorMessage } from '../../utils/api-error-message';
import { GlassContainer } from '../glass-container/glass-container';
import { InfoTip } from '../info-tip/info-tip';
import { WebhookCard } from '../webhook-card/webhook-card';

interface RevealedSecret {
  webhookId: string;
  value: string;
}

@Component({
  imports: [CursorShine, GlassContainer, InfoTip, WebhookCard],
  selector: 'app-webhook-editor',
  styleUrl: './webhook-editor.scss',
  templateUrl: './webhook-editor.html',
})
export class WebhookEditor {
  protected readonly webhooks = inject(WebhookStore);
  protected readonly eventOptions = WEBHOOK_EVENTS;
  protected readonly maxNameLength = MAX_WEBHOOK_NAME_LENGTH;

  protected readonly name = signal('');
  protected readonly selectedEvents = signal<ReadonlySet<string>>(new Set());
  protected readonly showErrors = signal(false);
  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);
  protected readonly revealedSecret = signal<RevealedSecret | null>(null);

  protected readonly nameError = computed(() =>
    this.name().trim() ? null : 'Give the webhook a name.',
  );
  protected readonly eventsError = computed(() =>
    this.selectedEvents().size ? null : 'Pick at least one event.',
  );

  private readonly destroyRef = inject(DestroyRef);

  protected toggleEvent(type: string, selected: boolean): void {
    this.selectedEvents.update((current) => {
      const next = new Set(current);
      if (selected) {
        next.add(type);
      } else {
        next.delete(type);
      }
      return next;
    });
  }

  protected create(event: SubmitEvent): void {
    event.preventDefault();
    if (this.creating()) {
      return;
    }
    if (this.nameError() || this.eventsError()) {
      this.showErrors.set(true);
      return;
    }

    const eventTypes = this.eventOptions
      .map((option) => option.type)
      .filter((type) => this.selectedEvents().has(type));
    this.creating.set(true);
    this.createError.set(null);

    this.webhooks
      .create(this.name(), eventTypes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ webhook, secret }) => {
          this.revealedSecret.set({ webhookId: webhook.id, value: secret });
          this.resetForm();
        },
        error: (error) => {
          this.createError.set(apiErrorMessage(error, "Couldn't create the webhook."));
          this.creating.set(false);
        },
      });
  }

  private resetForm(): void {
    this.name.set('');
    this.selectedEvents.set(new Set());
    this.showErrors.set(false);
    this.creating.set(false);
  }
}
