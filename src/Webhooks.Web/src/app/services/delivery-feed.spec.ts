import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Delivery, DeliveryStatus } from '../models/delivery';
import { Webhook } from '../models/webhook';
import {
  DELIVERY_POLL_INTERVAL_MS,
  DeliveryFeed,
  MAX_LOG_ENTRIES,
  MAX_PAGES_PER_POLL,
  pollCursor,
} from './delivery-feed';
import { DELIVERY_PAGE_SIZE, SUBSCRIPTIONS_URL } from './subscription-api';
import { WebhookStore } from './webhook-store';

function delivery(id: string, status: DeliveryStatus, overrides: Partial<Delivery> = {}): Delivery {
  const settled = status !== 'Pending';
  return {
    id,
    eventId: `evt-${id}`,
    subscriptionId: 'sub-1',
    eventType: 'order.created',
    status,
    attemptCount: settled ? 1 : 0,
    nextAttemptAt: '2026-12-16T12:00:00Z',
    lastAttemptAt: settled ? '2026-12-16T12:00:01Z' : null,
    lastStatusCode: status === 'Succeeded' ? 200 : null,
    lastError: status === 'Failed' ? 'Connection failed' : null,
    ...overrides,
  };
}

function webhook(id: string, name = `Hook ${id}`): Webhook {
  return {
    id,
    name,
    url: `https://shop.example/hooks/${id}`,
    receiverToken: `token-${id}`,
    receiverSecret: 'missing',
    eventTypes: ['order.created'],
    createdAt: new Date('2026-12-16T11:00:00Z'),
  };
}

function page(...items: Delivery[]) {
  return { items, nextCursor: null };
}

describe('pollCursor', () => {
  it('starts from the beginning when nothing is known', () => {
    expect(pollCursor([])).toBeUndefined();
  });

  it('continues after the newest delivery when every delivery is settled', () => {
    expect(
      pollCursor([
        delivery('a1', 'Succeeded'),
        delivery('a3', 'Failed'),
        delivery('a2', 'Succeeded'),
      ]),
    ).toBe('a3');
  });

  it('stops before the oldest pending delivery so it is fetched again', () => {
    expect(
      pollCursor([
        delivery('a1', 'Succeeded'),
        delivery('a4', 'Pending'),
        delivery('a3', 'Succeeded'),
        delivery('a2', 'Pending'),
      ]),
    ).toBe('a1');
  });

  it('starts from the beginning when the oldest delivery is pending', () => {
    expect(pollCursor([delivery('a1', 'Pending'), delivery('a2', 'Succeeded')])).toBeUndefined();
  });
});

describe('DeliveryFeed', () => {
  const webhooks = signal<Webhook[]>([]);
  let feed: DeliveryFeed;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    webhooks.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        DeliveryFeed,
        { provide: WebhookStore, useValue: { items: webhooks.asReadonly() } },
      ],
    });
    feed = TestBed.inject(DeliveryFeed);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function show(...list: Webhook[]): void {
    webhooks.set(list);
    TestBed.tick();
    vi.advanceTimersByTime(0);
  }

  function nextPoll(): void {
    vi.advanceTimersByTime(DELIVERY_POLL_INTERVAL_MS);
  }

  function expectPoll(webhookId: string, cursor: string | null = null): TestRequest {
    const request = http.expectOne(
      (req) => req.url === `${SUBSCRIPTIONS_URL}/${webhookId}/deliveries`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('limit')).toBe(String(DELIVERY_PAGE_SIZE));
    expect(request.request.params.get('cursor')).toBe(cursor);
    return request;
  }

  it('does not poll while there are no webhooks', () => {
    TestBed.tick();
    vi.advanceTimersByTime(DELIVERY_POLL_INTERVAL_MS * 3);

    http.expectNone(() => true);
    expect(feed.connection()).toBe('idle');
  });

  it('logs new deliveries in order and counts them', () => {
    show(webhook('sub-1', 'Orders'));
    expect(feed.connection()).toBe('connecting');

    expectPoll('sub-1').flush(page(delivery('a1', 'Succeeded'), delivery('a2', 'Pending')));

    expect(feed.entries().map(({ kind, deliveryId }) => [kind, deliveryId])).toEqual([
      ['delivered', 'a1'],
      ['queued', 'a2'],
    ]);
    expect(feed.entries()[0]).toMatchObject({
      webhookName: 'Orders',
      eventType: 'order.created',
      statusCode: 200,
      attempt: 1,
      at: new Date('2026-12-16T12:00:01Z'),
    });
    expect(feed.counts()).toEqual({ pending: 1, delivered: 1, failed: 0 });
    expect(feed.connection()).toBe('live');
  });

  it('fetches pending deliveries again and logs when they settle', () => {
    show(webhook('sub-1'));
    expectPoll('sub-1').flush(page(delivery('a1', 'Succeeded'), delivery('a2', 'Pending')));

    nextPoll();
    expectPoll('sub-1', 'a1').flush(
      page(delivery('a2', 'Failed', { lastStatusCode: 500, lastError: null })),
    );

    expect(feed.entries().at(-1)).toMatchObject({
      deliveryId: 'a2',
      kind: 'failed',
      statusCode: 500,
    });
    expect(feed.counts()).toEqual({ pending: 0, delivered: 1, failed: 1 });

    nextPoll();
    expectPoll('sub-1', 'a2').flush(page());
  });

  it('logs a delivery only once while its status stays the same', () => {
    show(webhook('sub-1'));
    expectPoll('sub-1').flush(page(delivery('a1', 'Pending')));

    nextPoll();
    expectPoll('sub-1').flush(page(delivery('a1', 'Pending')));

    expect(feed.entries().length).toBe(1);
  });

  it('polls every webhook', () => {
    show(webhook('sub-1', 'Orders'), webhook('sub-2', 'Audit'));

    expectPoll('sub-1').flush(page(delivery('a1', 'Succeeded')));
    expectPoll('sub-2').flush(page(delivery('b1', 'Succeeded', { subscriptionId: 'sub-2' })));

    expect(feed.entries().map((entry) => entry.webhookName)).toEqual(['Orders', 'Audit']);
  });

  it('skips polls while the page is hidden', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    show(webhook('sub-1'));
    http.expectNone(() => true);

    hidden.mockReturnValue(false);
    nextPoll();
    expectPoll('sub-1').flush(page());
  });

  it('reports the API as unreachable when a poll fails, but not for a deleted subscription', () => {
    show(webhook('sub-1'));
    expectPoll('sub-1').flush(null, { status: 503, statusText: 'Service Unavailable' });
    expect(feed.connection()).toBe('offline');

    nextPoll();
    expectPoll('sub-1').flush(null, { status: 404, statusText: 'Not Found' });
    expect(feed.connection()).toBe('live');
  });

  it('logs every failed attempt while a delivery is retried', () => {
    show(webhook('sub-1'));
    const retrying = (attemptCount: number) =>
      delivery('a1', 'Pending', { attemptCount, lastStatusCode: 503 });
    expectPoll('sub-1').flush(page(retrying(1)));
    nextPoll();
    expectPoll('sub-1').flush(page(retrying(1)));
    nextPoll();
    expectPoll('sub-1').flush(page(retrying(2)));

    expect(feed.entries().map(({ kind, attempt }) => [kind, attempt])).toEqual([
      ['retrying', 1],
      ['retrying', 2],
    ]);
    expect(feed.counts()).toEqual({ pending: 1, delivered: 0, failed: 0 });
  });

  it('reads the pages after a waiting delivery', () => {
    show(webhook('sub-1'));
    expectPoll('sub-1').flush({ items: [delivery('a1', 'Pending')], nextCursor: 'a1' });
    expectPoll('sub-1', 'a1').flush(page(delivery('a2', 'Succeeded')));

    expect(feed.entries().map(({ deliveryId }) => deliveryId)).toEqual(['a1', 'a2']);
  });

  it('stops after the page limit', () => {
    show(webhook('sub-1'));
    for (let i = 0; i < MAX_PAGES_PER_POLL; i++) {
      expectPoll('sub-1', i === 0 ? null : `d${i - 1}`).flush({
        items: [delivery(`d${i}`, 'Succeeded')],
        nextCursor: `d${i}`,
      });
    }

    http.expectNone(() => true);
    expect(feed.counts().delivered).toBe(MAX_PAGES_PER_POLL);
  });

  it('stops polling a removed webhook and drops its counts', () => {
    show(webhook('sub-1'));
    expectPoll('sub-1').flush(page(delivery('a1', 'Succeeded')));

    show();
    nextPoll();

    http.expectNone(() => true);
    expect(feed.counts()).toEqual({ pending: 0, delivered: 0, failed: 0 });
    expect(feed.connection()).toBe('idle');
    expect(feed.entries().length).toBe(1);
  });

  it('keeps only the latest log entries', () => {
    const ids = Array.from(
      { length: MAX_LOG_ENTRIES + 5 },
      (_, i) => `d${String(i).padStart(4, '0')}`,
    );
    show(webhook('sub-1'));
    expectPoll('sub-1').flush(page(...ids.map((id) => delivery(id, 'Succeeded'))));

    expect(feed.entries().length).toBe(MAX_LOG_ENTRIES);
    expect(feed.entries()[0].deliveryId).toBe(ids[5]);
    expect(feed.counts().delivered).toBe(MAX_LOG_ENTRIES + 5);
  });
});
