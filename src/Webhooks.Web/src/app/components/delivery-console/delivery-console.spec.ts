import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Delivery } from '../../models/delivery';
import { Webhook } from '../../models/webhook';
import { DeliveryLogEntry } from '../../services/delivery-feed';
import { SUBSCRIPTIONS_URL } from '../../services/subscription-api';
import { WebhookStore } from '../../services/webhook-store';
import { DeliveryConsole, describeEntry } from './delivery-console';

function entry(overrides: Partial<DeliveryLogEntry>): DeliveryLogEntry {
  return {
    sequence: 1,
    deliveryId: 'a1',
    webhookName: 'Orders',
    eventType: 'order.created',
    kind: 'delivered',
    at: new Date('2026-12-16T12:00:00Z'),
    attempt: 1,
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

  it('mentions the attempt after the first', () => {
    expect(describeEntry(entry({ kind: 'delivered', attempt: 3 }))).toBe('HTTP 200 · attempt 3');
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
});
