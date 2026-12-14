import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CursorShine } from '../../directives/cursor-shine';
import {
  BatchOrderSender,
  MAX_BATCH_SIZE,
  MAX_ORDERS_PER_SECOND,
} from '../../services/batch-order-sender';
import { clampWholeNumber } from '../../utils/clamp-whole-number';
import { GlassContainer } from '../glass-container/glass-container';

@Component({
  imports: [CursorShine, GlassContainer],
  selector: 'app-batch-order-bar',
  styleUrl: './batch-order-bar.scss',
  templateUrl: './batch-order-bar.html',
})
export class BatchOrderBar {
  protected readonly sender = inject(BatchOrderSender);
  protected readonly maxBatchSize = MAX_BATCH_SIZE;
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

  protected setCount(input: HTMLInputElement): void {
    const count = clampWholeNumber(input.valueAsNumber, 1, this.maxBatchSize);
    this.count.set(count);
    input.value = String(count);
  }

  protected setRate(input: HTMLInputElement): void {
    this.rate.set(input.valueAsNumber);
  }

  protected toggle(): void {
    if (this.sending()) {
      this.sender.stop();
    } else {
      this.sender.start(this.count(), this.rate());
    }
  }
}
