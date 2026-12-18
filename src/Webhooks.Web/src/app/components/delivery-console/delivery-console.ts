import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { DeliveryPayload } from '../../models/delivery';
import { DeliveryApi } from '../../services/delivery-api';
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

export function formatBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

export interface PayloadField {
  label: string;
  value: string;
}

export function toFields(body: string): PayloadField[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }

  const fields: PayloadField[] = [];
  const walk = (value: unknown, label: string): void => {
    if (value === null || typeof value !== 'object') {
      fields.push({ label, value: value === null ? '—' : String(value) });
      return;
    }
    const children = Array.isArray(value)
      ? value.map((item, index) => [`#${index + 1}`, item] as const)
      : Object.entries(value);
    if (children.length === 0) {
      fields.push({ label, value: '(empty)' });
    }
    for (const [key, child] of children) {
      walk(child, label ? `${label} › ${key}` : key);
    }
  };
  walk(parsed, '');
  return fields;
}

export interface OrderSummary {
  event: string;
  time: string;
  items: { name: string; quantity: number; price: number }[];
  total: number;
  orderId: string;
}

export function toOrderSummary(body: string): OrderSummary | null {
  try {
    const { type, timestamp, data } = JSON.parse(body);
    if (typeof type !== 'string') {
      return null;
    }
    return {
      event: type,
      time: timestamp,
      items: data?.items ?? [],
      total: data?.total,
      orderId: data?.orderId,
    };
  } catch {
    return null;
  }
}

@Component({
  imports: [CurrencyPipe, DatePipe, GlassContainer],
  providers: [DeliveryFeed],
  selector: 'app-delivery-console',
  styleUrl: './delivery-console.scss',
  templateUrl: './delivery-console.html',
})
export class DeliveryConsole {
  protected readonly feed = inject(DeliveryFeed);
  protected readonly tags = TAGS;
  protected readonly describe = describeEntry;
  protected readonly formatBody = formatBody;
  protected readonly toFields = toFields;
  protected readonly toOrderSummary = toOrderSummary;
  protected readonly raw = signal(false);
  protected readonly payloads = signal<ReadonlyMap<string, DeliveryPayload | 'loading' | 'error'>>(
    new Map(),
  );

  private readonly api = inject(DeliveryApi);

  protected readonly lines = computed(() => [...this.feed.entries()].reverse());
  protected readonly connectionLabel = computed(() => CONNECTION_LABELS[this.feed.connection()]);
  protected readonly hint = computed(() =>
    this.feed.connection() === 'idle'
      ? 'Create a webhook, then place an order. Deliveries show up here.'
      : 'Waiting for deliveries…',
  );

  protected toggled(entry: DeliveryLogEntry, open: boolean): void {
    const current = this.payloads().get(entry.deliveryId);
    if (!open || (current && current !== 'error')) {
      return;
    }

    this.setPayload(entry.deliveryId, 'loading');
    this.api.payload(entry.deliveryId).subscribe({
      next: (payload) => this.setPayload(entry.deliveryId, payload),
      error: () => this.setPayload(entry.deliveryId, 'error'),
    });
  }

  private setPayload(deliveryId: string, value: DeliveryPayload | 'loading' | 'error'): void {
    this.payloads.update((current) => new Map(current).set(deliveryId, value));
  }
}
