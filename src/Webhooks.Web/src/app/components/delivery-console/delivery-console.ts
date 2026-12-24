import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { DeliveryPayload } from '../../models/delivery';
import { DeliveryApi } from '../../services/delivery-api';
import {
  DeliveryFeed,
  DeliveryLogEntry,
  DeliveryLogKind,
  FeedConnection,
} from '../../services/delivery-feed';
import { DeliverySteps } from '../delivery-steps/delivery-steps';
import { GlassContainer } from '../glass-container/glass-container';
import { InfoTip } from '../info-tip/info-tip';

const TAGS: Record<DeliveryLogKind, string> = {
  queued: 'QUEUED',
  retrying: 'RETRY',
  delivered: 'OK',
  failed: 'FAIL',
};

const CONNECTION_LABELS: Record<FeedConnection, string> = {
  idle: 'No webhooks',
  connecting: 'Connecting…',
  live: 'Live',
  offline: 'API unreachable',
};

function secondsUntilRetry({ at, nextAttemptAt }: DeliveryLogEntry): number {
  return Math.max(1, Math.round((nextAttemptAt.getTime() - at.getTime()) / 1000));
}

export function describeEntry(entry: DeliveryLogEntry): string {
  const result =
    entry.statusCode === null ? (entry.error ?? 'Unknown error') : `HTTP ${entry.statusCode}`;
  const attempt = entry.attempt > 1 ? ` · attempt ${entry.attempt}` : '';
  switch (entry.kind) {
    case 'queued':
      return 'waiting to send';
    case 'retrying':
      return `${entry.statusCode === null ? 'No reply' : result} · retry in ${secondsUntilRetry(entry)}s`;
    case 'delivered':
    case 'failed':
      return `${result}${attempt}`;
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

export function toResponseFields(body: string): PayloadField[] | null {
  return (
    toFields(body)?.map((field) =>
      field.label === 'signature' && field.value === 'NoSecret'
        ? { ...field, value: 'Not checked' }
        : field,
    ) ?? null
  );
}

export interface SummaryLine {
  text: string;
  detail: string;
}

export interface SummaryRow {
  label: string;
  value: string;
  lines?: SummaryLine[];
}

interface LineItem {
  name: string;
  quantity: number;
  price?: number;
  productId?: number;
}

const LABELS: Record<string, string> = { type: 'Event', timestamp: 'Time' };
const MONEY_KEYS = new Set(['price', 'total']);
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLineItems(value: unknown): value is LineItem[] {
  return (
    Array.isArray(value) &&
    value.every((item) => isRecord(item) && typeof item['name'] === 'string')
  );
}

export function labelFor(key: string): string {
  if (LABELS[key]) {
    return LABELS[key];
  }
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\bid\b/g, 'ID');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (MONEY_KEYS.has(key) && typeof value === 'number') {
    return money.format(value);
  }
  if (key === 'timestamp' && typeof value === 'string' && !isNaN(Date.parse(value))) {
    return dateTime.format(new Date(value));
  }
  return String(value);
}

function toLine(item: LineItem): SummaryLine {
  const detail = [
    item.price === undefined ? null : `${money.format(item.price)} each`,
    item.productId === undefined ? null : `ID ${item.productId}`,
  ];
  return {
    text: `${item.quantity} × ${item.name}`,
    detail: detail.filter((part) => part !== null).join(' · '),
  };
}

function toRows(key: string, value: unknown): SummaryRow[] {
  const label = labelFor(key);
  if (isLineItems(value)) {
    return [{ label, value: '', lines: value.map(toLine) }];
  }
  if (value !== null && typeof value === 'object') {
    return (toFields(JSON.stringify(value)) ?? []).map((field) => ({
      label: field.label ? `${label} › ${field.label}` : label,
      value: field.value,
    }));
  }
  return [{ label, value: formatValue(key, value) }];
}

export function toRequestSummary(body: string): SummaryRow[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || typeof parsed['type'] !== 'string') {
    return null;
  }

  return Object.entries(parsed).flatMap(([key, value]) =>
    key === 'data' && isRecord(value)
      ? Object.entries(value).flatMap(([dataKey, dataValue]) => toRows(dataKey, dataValue))
      : toRows(key, value),
  );
}

@Component({
  imports: [DatePipe, DeliverySteps, GlassContainer, InfoTip],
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
  protected readonly toResponseFields = toResponseFields;
  protected readonly toRequestSummary = toRequestSummary;
  protected readonly raw = signal(false);
  protected readonly payloads = signal<ReadonlyMap<number, DeliveryPayload | 'loading' | 'error'>>(
    new Map(),
  );

  private readonly api = inject(DeliveryApi);

  protected readonly lines = computed(() => {
    const entries = this.feed.entries();
    const latest = new Map(entries.map(({ deliveryId, sequence }) => [deliveryId, sequence]));
    return entries
      .filter(({ deliveryId, sequence }) => latest.get(deliveryId) === sequence)
      .reverse();
  });
  protected readonly connectionLabel = computed(() => CONNECTION_LABELS[this.feed.connection()]);
  protected readonly hint = computed(() =>
    this.feed.connection() === 'idle'
      ? 'Create a webhook, then place an order. Deliveries show up here.'
      : 'Waiting for deliveries…',
  );

  protected toggled(entry: DeliveryLogEntry, open: boolean): void {
    const current = this.payloads().get(entry.sequence);
    if (!open || (current && current !== 'error')) {
      return;
    }

    this.setPayload(entry.sequence, 'loading');
    this.api.payload(entry.deliveryId).subscribe({
      next: (payload) => this.setPayload(entry.sequence, payload),
      error: () => this.setPayload(entry.sequence, 'error'),
    });
  }

  private setPayload(sequence: number, value: DeliveryPayload | 'loading' | 'error'): void {
    this.payloads.update((current) => new Map(current).set(sequence, value));
  }
}
