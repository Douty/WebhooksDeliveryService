import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { WEBHOOK_EVENTS } from '../../data/webhook-events';
import { Webhook } from '../../models/webhook';
import { WebhookStore } from '../../services/webhook-store';
import { apiErrorMessage } from '../../utils/api-error-message';
import { InfoTip } from '../info-tip/info-tip';

const COPIED_MESSAGE_MS = 1500;
const EVENT_LABELS = new Map(WEBHOOK_EVENTS.map((option) => [option.type, option.label]));

type CardAction = 'removing' | 'rotating' | 'saving';

@Component({
  imports: [InfoTip],
  selector: 'app-webhook-card',
  styleUrl: './webhook-card.scss',
  templateUrl: './webhook-card.html',
})
export class WebhookCard {
  readonly webhook = input.required<Webhook>();
  readonly newSecret = input<string | null>(null);

  protected readonly eventLabels = EVENT_LABELS;
  protected readonly shownSecret = linkedSignal(() => this.newSecret());
  protected readonly action = signal<CardAction | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmingRotate = signal(false);
  protected readonly editingSecret = signal(false);
  protected readonly secretDraft = signal('');
  protected readonly copiedKey = signal<string | null>(null);

  protected readonly busy = computed(() => this.action() !== null);
  protected readonly showSecretForm = computed(
    () => this.webhook().receiverSecret !== 'saved' || this.editingSecret(),
  );

  private readonly webhooks = inject(WebhookStore);
  private readonly destroyRef = inject(DestroyRef);

  protected rotate(): void {
    this.confirmingRotate.set(false);
    this.run(
      'rotating',
      this.webhooks.rotateSecret(this.webhook().id),
      "Couldn't rotate the secret.",
      (secret) => this.shownSecret.set(secret),
    );
  }

  protected saveSecret(event: SubmitEvent): void {
    event.preventDefault();
    if (!this.secretDraft().trim()) {
      return;
    }

    this.run(
      'saving',
      this.webhooks.saveReceiverSecret(this.webhook(), this.secretDraft()),
      "Couldn't save the secret.",
      () => {
        this.secretDraft.set('');
        this.editingSecret.set(false);
      },
    );
  }

  protected cancelSecretEdit(): void {
    this.secretDraft.set('');
    this.editingSecret.set(false);
  }

  protected remove(): void {
    this.run('removing', this.webhooks.remove(this.webhook().id), "Couldn't delete the webhook.");
  }

  protected async copy(text: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    this.copiedKey.set(key);
    setTimeout(() => {
      if (this.copiedKey() === key) {
        this.copiedKey.set(null);
      }
    }, COPIED_MESSAGE_MS);
  }

  private run<T>(
    action: CardAction,
    request: Observable<T>,
    fallbackError: string,
    onSuccess: (result: T) => void = () => undefined,
  ): void {
    if (this.busy()) {
      return;
    }
    this.action.set(action);
    this.error.set(null);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.action.set(null);
        onSuccess(result);
      },
      error: (error) => {
        this.action.set(null);
        this.error.set(apiErrorMessage(error, fallbackError));
      },
    });
  }
}
