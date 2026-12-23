import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CursorShine } from '../../directives/cursor-shine';
import { BatchOrderSender, MAX_ORDERS_PER_SECOND } from '../../services/batch-order-sender';
import { WebhookReminder } from '../../services/webhook-reminder';
import { GlassContainer } from '../glass-container/glass-container';
import { InfoTip } from '../info-tip/info-tip';

@Component({
  imports: [CursorShine, GlassContainer, InfoTip],
  selector: 'app-batch-order-bar',
  styleUrl: './batch-order-bar.scss',
  templateUrl: './batch-order-bar.html',
})
export class BatchOrderBar {
  protected readonly sender = inject(BatchOrderSender);
  private readonly reminder = inject(WebhookReminder);
  protected readonly countOptions = [5, 25, 100, 1000];
  protected readonly maxRate = MAX_ORDERS_PER_SECOND;
  protected readonly count = signal(25);
  protected readonly rate = signal(5);
  protected readonly sending = computed(() => this.sender.status() === 'sending');
  protected readonly estimatedSeconds = computed(() =>
    Math.max(1, Math.ceil(this.count() / this.rate())),
  );
  protected readonly progressLabel = computed(() => {
    const { completed, succeeded, total } = this.sender;
    switch (this.sender.status()) {
      case 'sending':
        return `Sent ${completed()} / ${total()}`;
      case 'done':
        return `Done: ${succeeded()} sent`;
      case 'stopped':
        return `Stopped at ${completed()} / ${total()}`;
      default:
        return '';
    }
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.sender.stop());
  }

  protected setCount(select: HTMLSelectElement): void {
    this.count.set(Number(select.value));
  }

  protected setRate(input: HTMLInputElement): void {
    this.rate.set(input.valueAsNumber);
  }

  protected toggle(): void {
    if (this.sending()) {
      this.sender.stop();
    } else {
      this.reminder.remindBefore(() => this.sender.start(this.count(), this.rate()));
    }
  }
}
