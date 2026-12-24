import { HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  catchError,
  EMPTY,
  exhaustMap,
  expand,
  filter,
  forkJoin,
  map,
  Observable,
  of,
  reduce,
  switchMap,
  take,
  timer,
} from 'rxjs';
import { Delivery, DeliveryPage } from '../models/delivery';
import { Webhook } from '../models/webhook';
import { SubscriptionApi } from './subscription-api';
import { WebhookStore } from './webhook-store';

export const DELIVERY_POLL_INTERVAL_MS = 2000;
export const MAX_LOG_ENTRIES = 200;
export const MAX_PAGES_PER_POLL = 10;

export type DeliveryLogKind = 'queued' | 'retrying' | 'delivered' | 'failed';
export type FeedConnection = 'idle' | 'connecting' | 'live' | 'offline';

export interface DeliveryLogEntry {
  sequence: number;
  deliveryId: string;
  webhookName: string;
  eventType: string;
  kind: DeliveryLogKind;
  at: Date;
  attempt: number;
  nextAttemptAt: Date;
  statusCode: number | null;
  error: string | null;
}

export interface DeliveryCounts {
  pending: number;
  delivered: number;
  failed: number;
}

interface PollResult {
  webhook: Webhook;
  deliveries: Delivery[];
  failed: boolean;
}

function logKind({ status, attemptCount }: Delivery): DeliveryLogKind {
  switch (status) {
    case 'Pending':
      return attemptCount > 0 ? 'retrying' : 'queued';
    case 'Succeeded':
      return 'delivered';
    case 'Failed':
      return 'failed';
  }
}

export function pollCursor(deliveries: Iterable<Delivery>): string | undefined {
  const all = [...deliveries];
  const firstPending = all
    .filter((delivery) => delivery.status === 'Pending')
    .reduce<string | undefined>(
      (min, { id }) => (min === undefined || id < min ? id : min),
      undefined,
    );

  let cursor: string | undefined;
  for (const { id } of all) {
    const beforePending = firstPending === undefined || id < firstPending;
    if (beforePending && (cursor === undefined || id > cursor)) {
      cursor = id;
    }
  }
  return cursor;
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

@Injectable()
export class DeliveryFeed {
  private readonly api = inject(SubscriptionApi);
  private readonly webhooks = inject(WebhookStore);
  private readonly document = inject(DOCUMENT);
  private readonly known = new Map<string, Map<string, Delivery>>();
  private sequence = 0;

  private readonly logEntries = signal<DeliveryLogEntry[]>([]);
  private readonly countState = signal<DeliveryCounts>({ pending: 0, delivered: 0, failed: 0 });
  private readonly connectionState = signal<FeedConnection>('idle');

  readonly entries = this.logEntries.asReadonly();
  readonly counts = this.countState.asReadonly();
  readonly connection = this.connectionState.asReadonly();

  constructor() {
    toObservable(this.webhooks.items)
      .pipe(
        switchMap((webhooks) => this.watch(webhooks)),
        takeUntilDestroyed(),
      )
      .subscribe((results) => this.apply(results));
  }

  private watch(webhooks: readonly Webhook[]): Observable<PollResult[]> {
    this.forgetRemoved(webhooks);
    if (webhooks.length === 0) {
      this.connectionState.set('idle');
      return EMPTY;
    }
    if (this.connectionState() === 'idle') {
      this.connectionState.set('connecting');
    }
    return timer(0, DELIVERY_POLL_INTERVAL_MS).pipe(
      filter(() => !this.document.hidden),
      exhaustMap(() => forkJoin(webhooks.map((webhook) => this.poll(webhook)))),
    );
  }

  private poll(webhook: Webhook): Observable<PollResult> {
    const cursor = pollCursor(this.known.get(webhook.id)?.values() ?? []);
    return this.api.listDeliveries(webhook.id, cursor).pipe(
      expand((page) =>
        page.nextCursor ? this.api.listDeliveries(webhook.id, page.nextCursor) : EMPTY,
      ),
      take(MAX_PAGES_PER_POLL),
      reduce<DeliveryPage, Delivery[]>((all, page) => [...all, ...page.items], []),
      map((deliveries): PollResult => ({ webhook, deliveries, failed: false })),
      catchError((error) => of({ webhook, deliveries: [], failed: !isNotFound(error) })),
    );
  }

  private apply(results: PollResult[]): void {
    const added: DeliveryLogEntry[] = [];
    for (const { webhook, deliveries } of results) {
      const known = this.knownFor(webhook.id);
      for (const delivery of deliveries) {
        const previous = known.get(delivery.id);
        known.set(delivery.id, delivery);
        if (
          previous?.status !== delivery.status ||
          previous.attemptCount !== delivery.attemptCount
        ) {
          added.push(this.toEntry(webhook, delivery));
        }
      }
    }

    if (added.length > 0) {
      this.logEntries.update((entries) => [...entries, ...added].slice(-MAX_LOG_ENTRIES));
    }
    this.countState.set(this.countKnown());
    this.connectionState.set(results.some((result) => result.failed) ? 'offline' : 'live');
  }

  private toEntry(webhook: Webhook, delivery: Delivery): DeliveryLogEntry {
    return {
      sequence: ++this.sequence,
      deliveryId: delivery.id,
      webhookName: webhook.name,
      eventType: delivery.eventType,
      kind: logKind(delivery),
      at: new Date(delivery.lastAttemptAt ?? delivery.nextAttemptAt),
      attempt: delivery.attemptCount,
      nextAttemptAt: new Date(delivery.nextAttemptAt),
      statusCode: delivery.lastStatusCode,
      error: delivery.lastError,
    };
  }

  private knownFor(webhookId: string): Map<string, Delivery> {
    let known = this.known.get(webhookId);
    if (!known) {
      known = new Map();
      this.known.set(webhookId, known);
    }
    return known;
  }

  private forgetRemoved(webhooks: readonly Webhook[]): void {
    const ids = new Set(webhooks.map((webhook) => webhook.id));
    for (const id of this.known.keys()) {
      if (!ids.has(id)) {
        this.known.delete(id);
      }
    }
    this.countState.set(this.countKnown());
  }

  private countKnown(): DeliveryCounts {
    const counts: DeliveryCounts = { pending: 0, delivered: 0, failed: 0 };
    for (const deliveries of this.known.values()) {
      for (const { status } of deliveries.values()) {
        if (status === 'Pending') counts.pending++;
        else if (status === 'Succeeded') counts.delivered++;
        else counts.failed++;
      }
    }
    return counts;
  }
}
