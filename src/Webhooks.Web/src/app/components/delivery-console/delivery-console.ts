import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import {
  DeliveryFeed,
  DeliveryLogEntry,
  DeliveryLogKind,
  FeedConnection,
} from '../../services/delivery-feed';
import { GlassContainer } from '../glass-container/glass-container';

const TAGS: Record<DeliveryLogKind, string> = {
  queued: 'QUEUED',
  delivered: 'OK',
  failed: 'FAIL',
};

const CONNECTION_LABELS: Record<FeedConnection, string> = {
  idle: 'No webhooks',
  connecting: 'Connecting…',
  live: 'Live',
  offline: 'API unreachable',
};

export function describeEntry(entry: DeliveryLogEntry): string {
  const attempt = entry.attempt > 1 ? ` · attempt ${entry.attempt}` : '';
  switch (entry.kind) {
    case 'queued':
      return 'waiting to send';
    case 'delivered':
      return `HTTP ${entry.statusCode}${attempt}`;
    case 'failed':
      return `${entry.statusCode === null ? (entry.error ?? 'Unknown error') : `HTTP ${entry.statusCode}`}${attempt}`;
  }
}

@Component({
  imports: [DatePipe, GlassContainer],
  providers: [DeliveryFeed],
  selector: 'app-delivery-console',
  styleUrl: './delivery-console.scss',
  templateUrl: './delivery-console.html',
})
export class DeliveryConsole {
  protected readonly feed = inject(DeliveryFeed);
  protected readonly tags = TAGS;
  protected readonly describe = describeEntry;

  protected readonly lines = computed(() => [...this.feed.entries()].reverse());
  protected readonly connectionLabel = computed(() => CONNECTION_LABELS[this.feed.connection()]);
  protected readonly hint = computed(() =>
    this.feed.connection() === 'idle'
      ? 'Create a webhook, then place an order. Deliveries show up here.'
      : 'Waiting for deliveries…',
  );
}
