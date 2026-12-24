import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Delivery, DeliveryPayload } from '../../models/delivery';
import { Webhook } from '../../models/webhook';
import { DELIVERIES_URL } from '../../services/delivery-api';
import { DELIVERY_POLL_INTERVAL_MS, DeliveryLogEntry } from '../../services/delivery-feed';
import { SUBSCRIPTIONS_URL } from '../../services/subscription-api';
import { WebhookStore } from '../../services/webhook-store';
import {
  DeliveryConsole,
  describeEntry,
  formatBody,
  labelFor,
  toFields,
  toRequestSummary,
  toResponseFields,
} from './delivery-console';

function entry(overrides: Partial<DeliveryLogEntry>): DeliveryLogEntry {
  return {
    sequence: 1,
    deliveryId: 'a1',
    webhookName: 'Orders',
    eventType: 'order.created',
    kind: 'delivered',
    at: new Date('2026-12-16T12:00:00Z'),
    attempt: 1,
    nextAttemptAt: new Date('2026-12-16T12:00:05Z'),
    statusCode: 200,
    error: null,
    ...overrides,
  };
}

describe('describeEntry', () => {
  it('describes each kind of log entry', () => {
    expect(describeEntry(entry({ kind: 'queued', statusCode: null, attempt: 0 }))).toBe(
      'waiting to send',
    );
    expect(describeEntry(entry({ kind: 'delivered' }))).toBe('HTTP 200');
    expect(describeEntry(entry({ kind: 'failed', statusCode: 500 }))).toBe('HTTP 500');
    expect(
      describeEntry(entry({ kind: 'failed', statusCode: null, error: 'Request timed out' })),
    ).toBe('Request timed out');
  });

  it('says when a failed delivery is tried again', () => {
    expect(describeEntry(entry({ kind: 'retrying', statusCode: 503 }))).toBe(
      'HTTP 503 · retry in 5s',
    );
    expect(
      describeEntry(entry({ kind: 'retrying', statusCode: null, error: 'Connection failed' })),
    ).toBe('No reply · retry in 5s');
  });

  it('mentions the attempt after the first', () => {
    expect(describeEntry(entry({ kind: 'delivered', attempt: 3 }))).toBe('HTTP 200 · attempt 3');
  });
});

describe('formatBody', () => {
  it('pretty-prints JSON and leaves anything else as it is', () => {
    expect(formatBody('{"ok":true,"items":[1]}')).toBe(
      '{\n  "ok": true,\n  "items": [\n    1\n  ]\n}',
    );
    expect(formatBody('<h1>Bad Gateway</h1>')).toBe('<h1>Bad Gateway</h1>');
    expect(formatBody('')).toBe('');
  });
});

describe('toFields', () => {
  it('lists every value with a readable path', () => {
    expect(
      toFields(
        '{"type":"order.created","data":{"items":[{"name":"Keyboard"}],"tags":[],"note":null}}',
      ),
    ).toEqual([
      { label: 'type', value: 'order.created' },
      { label: 'data › items › #1 › name', value: 'Keyboard' },
      { label: 'data › tags', value: '(empty)' },
      { label: 'data › note', value: '—' },
    ]);
  });

  it('gives up on anything that is not JSON', () => {
    expect(toFields('<h1>Bad Gateway</h1>')).toBeNull();
  });
});

describe('toResponseFields', () => {
  it('explains a signature nobody checked and keeps everything else', () => {
    expect(toResponseFields('{"accepted":true,"signature":"NoSecret"}')).toEqual([
      { label: 'accepted', value: 'true' },
      { label: 'signature', value: 'Not checked' },
    ]);
    expect(toResponseFields('not json')).toBeNull();
  });
});

describe('labelFor', () => {
  it('names the envelope fields and turns camelCase keys into words', () => {
    expect(labelFor('type')).toBe('Event');
    expect(labelFor('timestamp')).toBe('Time');
    expect(labelFor('orderId')).toBe('Order ID');
    expect(labelFor('cartQuantity')).toBe('Cart quantity');
    expect(labelFor('total')).toBe('Total');
  });
});

describe('toRequestSummary', () => {
  const time = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date('2026-12-18T12:00:00Z'));

  it('gives an order one row per JSON field, in the same order', () => {
    const body =
      '{"type":"order.created","timestamp":"2026-12-18T12:00:00Z","data":{"orderId":"o-1","items":[{"productId":2,"name":"Keyboard","quantity":2,"price":250}],"total":500}}';

    expect(toRequestSummary(body)).toEqual([
      { label: 'Event', value: 'order.created' },
      { label: 'Time', value: time },
      { label: 'Order ID', value: 'o-1' },
      {
        label: 'Items',
        value: '',
        lines: [{ text: '2 × Keyboard', detail: '$250.00 each · ID 2' }],
      },
      { label: 'Total', value: '$500.00' },
    ]);
  });

  it('gives a cart event its own fields and nothing an order has', () => {
    const body =
      '{"type":"cart.item_added","timestamp":"2026-12-18T12:00:00Z","data":{"productId":2,"name":"Keyboard","quantity":1,"price":250,"cartQuantity":3}}';

    expect(toRequestSummary(body)).toEqual([
      { label: 'Event', value: 'cart.item_added' },
      { label: 'Time', value: time },
      { label: 'Product ID', value: '2' },
      { label: 'Name', value: 'Keyboard' },
      { label: 'Quantity', value: '1' },
      { label: 'Price', value: '$250.00' },
      { label: 'Cart quantity', value: '3' },
    ]);
  });

  it('flattens nested objects it has no special view for', () => {
    const body = '{"type":"x","data":{"customer":{"name":"Ada","vip":true}}}';

    expect(toRequestSummary(body)).toEqual([
      { label: 'Event', value: 'x' },
      { label: 'Customer › name', value: 'Ada' },
      { label: 'Customer › vip', value: 'true' },
    ]);
  });

  it('gives up on bodies that are not events', () => {
    expect(toRequestSummary('not json')).toBeNull();
    expect(toRequestSummary('{"accepted":true}')).toBeNull();
  });
});

describe('DeliveryConsole', () => {
  const webhooks = signal<Webhook[]>([]);
  let fixture: ComponentFixture<DeliveryConsole>;
  let http: HttpTestingController;

  function text(selector: string): string | undefined {
    return fixture.nativeElement.querySelector(selector)?.textContent?.trim();
  }

  function lines(): string[] {
    return [...fixture.nativeElement.querySelectorAll('.line')].map((line: Element) =>
      [...line.children].map((part) => part.textContent!.trim()).join(' '),
    );
  }

  function delivery(id: string, overrides: Partial<Delivery>): Delivery {
    return {
      id,
      eventId: `evt-${id}`,
      subscriptionId: 'sub-1',
      eventType: 'order.created',
      status: 'Succeeded',
      attemptCount: 1,
      nextAttemptAt: '2026-12-16T12:00:00Z',
      lastAttemptAt: '2026-12-16T12:00:01Z',
      lastStatusCode: 200,
      lastError: null,
      ...overrides,
    };
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    webhooks.set([]);
    await TestBed.configureTestingModule({
      imports: [DeliveryConsole],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WebhookStore, useValue: { items: webhooks.asReadonly() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DeliveryConsole);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('asks for a webhook before there is anything to show', () => {
    expect(text('.connection')).toBe('No webhooks');
    expect(text('.hint')).toContain('Create a webhook');
    expect(lines()).toEqual([]);
  });

  it('shows delivery lines newest first in the DOM, with counts', () => {
    webhooks.set([
      {
        id: 'sub-1',
        name: 'Orders',
        url: 'https://shop.example/hooks/t',
        receiverToken: 't',
        receiverSecret: 'missing',
        eventTypes: ['order.created'],
        createdAt: new Date(),
      },
    ]);
    fixture.detectChanges();
    vi.advanceTimersByTime(0);

    http
      .expectOne((req) => req.url === `${SUBSCRIPTIONS_URL}/sub-1/deliveries`)
      .flush({
        items: [
          delivery('a1', {}),
          delivery('a2', {
            status: 'Failed',
            lastStatusCode: null,
            lastError: 'Connection failed',
          }),
        ],
        nextCursor: null,
      });
    fixture.detectChanges();

    expect(text('.connection')).toBe('Live');
    expect(lines()).toEqual([
      expect.stringMatching(/FAIL order\.created → Orders Connection failed$/),
      expect.stringMatching(/OK order\.created → Orders HTTP 200$/),
    ]);
    expect(text('.count.delivered dd')).toBe('1');
    expect(text('.count.failed dd')).toBe('1');
    expect(text('.count.pending dd')).toBe('0');
  });

  describe('delivery details', () => {
    const ordersWebhook: Webhook = {
      id: 'sub-1',
      name: 'Orders',
      url: 'https://shop.example/hooks/t',
      receiverToken: 't',
      receiverSecret: 'missing',
      eventTypes: ['order.created'],
      createdAt: new Date(),
    };

    const payload: DeliveryPayload = {
      requestHeaders: 'webhook-id: a1',
      durationMs: 84,
      requestBody:
        '{"type":"order.created","timestamp":"2026-12-18T12:00:00Z","data":{"orderId":"o-1","items":[{"name":"Keyboard","quantity":2,"price":250}],"total":500}}',
      responseBody: '{"accepted":true}',
    };

    function showDeliveries(items: Delivery[]): void {
      webhooks.set([ordersWebhook]);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      http
        .expectOne((req) => req.url === `${SUBSCRIPTIONS_URL}/sub-1/deliveries`)
        .flush({ items, nextCursor: null });
      fixture.detectChanges();
    }

    function setOpen(open: boolean): void {
      const details: HTMLDetailsElement = fixture.nativeElement.querySelector('details.entry');
      details.open = open;
      details.dispatchEvent(new Event('toggle'));
      fixture.detectChanges();
    }

    function openWith(body: DeliveryPayload): void {
      setOpen(true);
      http.expectOne(`${DELIVERIES_URL}/a1/payload`).flush(body);
      fixture.detectChanges();
    }

    function detailText(): string {
      return fixture.nativeElement.querySelector('.attempt').textContent;
    }

    it('only lets sent deliveries expand', () => {
      showDeliveries([
        delivery('a1', {}),
        delivery('a2', { status: 'Pending', attemptCount: 0, lastAttemptAt: null }),
      ]);

      expect(fixture.nativeElement.querySelectorAll('details.entry').length).toBe(1);
      expect(fixture.nativeElement.querySelectorAll('p.line.queued').length).toBe(1);
    });

    it('loads the payload when opened and shows an order summary', () => {
      showDeliveries([delivery('a1', {})]);

      setOpen(true);
      expect(detailText()).toContain('Loading');
      http.expectOne(`${DELIVERIES_URL}/a1/payload`).flush(payload);
      fixture.detectChanges();

      const labels = [...fixture.nativeElement.querySelectorAll('.fields dt')].map((dt: Element) =>
        dt.textContent?.trim(),
      );
      expect(labels).toEqual(['Event', 'Time', 'Order ID', 'Items', 'Total', 'accepted']);
      expect(detailText()).toContain('2 × Keyboard');
      expect(detailText()).toContain('$250.00 each');
      expect(detailText()).toContain('$500.00');
      expect(detailText()).toContain('o-1');
      expect(detailText()).toContain('HTTP 200 in 84 ms');
      expect(detailText()).toContain('webhook-id: a1');
    });

    it('replaces the queued line once the delivery finishes', () => {
      showDeliveries([delivery('a1', { status: 'Pending', attemptCount: 0, lastAttemptAt: null })]);
      expect(lines().length).toBe(1);

      vi.advanceTimersByTime(DELIVERY_POLL_INTERVAL_MS);
      http
        .expectOne((req) => req.url === `${SUBSCRIPTIONS_URL}/sub-1/deliveries`)
        .flush({ items: [delivery('a1', {})], nextCursor: null });
      fixture.detectChanges();

      expect(lines()).toEqual([expect.stringMatching(/OK order\.created/)]);
    });

    it('replaces a retrying line and loads the new result when opened', () => {
      showDeliveries([delivery('a1', { status: 'Pending', lastStatusCode: 503 })]);
      expect(lines()).toEqual([
        expect.stringMatching(/RETRY order\.created → Orders HTTP 503 · retry in/),
      ]);
      openWith({ ...payload, responseBody: 'busy' });
      expect(detailText()).toContain('Retry scheduled');

      vi.advanceTimersByTime(DELIVERY_POLL_INTERVAL_MS);
      http
        .expectOne((req) => req.url === `${SUBSCRIPTIONS_URL}/sub-1/deliveries`)
        .flush({ items: [delivery('a1', { attemptCount: 2 })], nextCursor: null });
      fixture.detectChanges();

      expect(lines()).toEqual([
        expect.stringMatching(/OK order\.created → Orders HTTP 200 · attempt 2/),
      ]);
      openWith(payload);
      expect(detailText()).not.toContain('Retry scheduled');
    });

    it('shows a cart event with its own fields', () => {
      showDeliveries([delivery('a1', {})]);
      openWith({
        requestHeaders: null,
        durationMs: null,
        requestBody:
          '{"type":"cart.item_removed","timestamp":"2026-12-18T12:00:00Z","data":{"productId":2,"name":"Keyboard","quantity":1,"price":250,"cartQuantity":0}}',
        responseBody: null,
      });

      const labels = [...fixture.nativeElement.querySelectorAll('.fields dt')].map((dt: Element) =>
        dt.textContent?.trim(),
      );
      expect(labels).toEqual([
        'Event',
        'Time',
        'Product ID',
        'Name',
        'Quantity',
        'Price',
        'Cart quantity',
      ]);
      expect(detailText()).toContain('Keyboard');
      expect(detailText()).toContain('$250.00');
    });

    it('switches to the raw JSON with the toggle', () => {
      showDeliveries([delivery('a1', {})]);
      openWith(payload);

      expect(text('.view-toggle')).toBe('Friendly view');

      fixture.nativeElement.querySelector('.view-toggle').click();
      fixture.detectChanges();

      expect(text('.view-toggle')).toBe('Raw JSON');
      expect(fixture.nativeElement.querySelector('.fields')).toBeNull();
      expect(detailText()).toContain('"orderId": "o-1"');
      expect(detailText()).toContain('"accepted": true');
    });

    it('does not load again when reopened', () => {
      showDeliveries([delivery('a1', {})]);
      openWith(payload);

      setOpen(false);
      setOpen(true);

      http.expectNone(`${DELIVERIES_URL}/a1/payload`);
    });

    it('says when nothing came back', () => {
      showDeliveries([
        delivery('a1', { status: 'Failed', lastStatusCode: null, lastError: 'Connection failed' }),
      ]);
      openWith({ ...payload, responseBody: null });

      expect(detailText()).toContain('Connection failed');
      expect(detailText()).toContain('No response');
    });

    it('shows response bodies as text, never as HTML', () => {
      showDeliveries([delivery('a1', {})]);
      openWith({ ...payload, responseBody: '<img src="x">' });

      expect(fixture.nativeElement.querySelector('.attempt img')).toBeNull();
      expect(detailText()).toContain('<img src="x">');
    });
  });
});
