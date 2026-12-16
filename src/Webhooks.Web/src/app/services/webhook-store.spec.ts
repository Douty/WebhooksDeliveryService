import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HOOKS_API_URL } from './hook-receiver-api';
import { CreateSubscriptionResponse, SUBSCRIPTIONS_URL } from './subscription-api';
import {
  CreatedWebhook,
  createWebhookUrl,
  MAX_WEBHOOK_NAME_LENGTH,
  WEBHOOK_BASE_URL,
  WebhookStore,
} from './webhook-store';

function createdResponse(
  id: string,
  url: string,
  eventTypes: string[],
): CreateSubscriptionResponse {
  return {
    subscription: { id, url, eventTypes, createdAt: '2026-12-14T18:00:00Z', isActive: true },
    secret: `secret-${id}`,
  };
}

describe('createWebhookUrl', () => {
  it('builds a hooks URL on the given base', () => {
    expect(createWebhookUrl('abc', 'https://shop.example')).toBe('https://shop.example/hooks/abc');
  });
});

describe('WebhookStore', () => {
  let store: WebhookStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WEBHOOK_BASE_URL, useValue: 'https://shop.example' },
      ],
    });
    store = TestBed.inject(WebhookStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function createAndRespond(name: string, eventTypes: string[], id: string): CreatedWebhook {
    let created: CreatedWebhook | undefined;
    store.create(name, eventTypes).subscribe((result) => (created = result));

    const request = http.expectOne(SUBSCRIPTIONS_URL);
    request.flush(createdResponse(id, request.request.body.url, eventTypes), {
      status: 201,
      statusText: 'Created',
    });
    return created!;
  }

  it('registers a subscription with a fresh hooks URL and the chosen events', () => {
    store.create('Orders', ['order.created']).subscribe();
    store.create('Orders', ['order.created']).subscribe();

    const [first, second] = http.match(SUBSCRIPTIONS_URL);
    expect(first.request.method).toBe('POST');
    expect(first.request.body.eventTypes).toEqual(['order.created']);
    expect(first.request.body.url).toMatch(/^https:\/\/shop\.example\/hooks\/[0-9a-f-]{36}$/);
    expect(first.request.body.url).not.toBe(second.request.body.url);
  });

  it('returns the secret and lists the webhook with the API id, newest first', () => {
    createAndRespond('First', ['order.created'], 'id-1');
    const { webhook, secret } = createAndRespond('Second', ['cart.item_added'], 'id-2');

    expect(secret).toBe('secret-id-2');
    expect(webhook.id).toBe('id-2');
    expect(store.items().map((item) => item.name)).toEqual(['Second', 'First']);
  });

  it('trims the name and keeps it within the length limit', () => {
    const { webhook } = createAndRespond(
      `  ${'x'.repeat(MAX_WEBHOOK_NAME_LENGTH + 10)}  `,
      ['order.created'],
      'id-1',
    );

    expect(webhook.name.length).toBe(MAX_WEBHOOK_NAME_LENGTH);
  });

  it('adds nothing when the API rejects the webhook', () => {
    let failed = false;
    store.create('Orders', ['order.created']).subscribe({ error: () => (failed = true) });

    http
      .expectOne(SUBSCRIPTIONS_URL)
      .flush(
        { errors: { Url: ['Url must be an absolute https URL.'] } },
        { status: 400, statusText: 'Bad Request' },
      );

    expect(failed).toBe(true);
    expect(store.items()).toEqual([]);
  });

  it('starts without a receiver secret and remembers the URL token', () => {
    const { webhook } = createAndRespond('Orders', ['order.created'], 'id-1');

    expect(webhook.receiverSecret).toBe('missing');
    expect(webhook.url).toBe(`https://shop.example/hooks/${webhook.receiverToken}`);
  });

  it('saves the trimmed secret to the receiver for that URL', () => {
    const { webhook } = createAndRespond('Orders', ['order.created'], 'id-1');

    store.saveReceiverSecret(webhook, '  ABC  ').subscribe();
    const request = http.expectOne(`${HOOKS_API_URL}/${webhook.receiverToken}/secret`);
    expect(request.request.body).toEqual({ secret: 'ABC' });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(store.items()[0].receiverSecret).toBe('saved');
  });

  it('marks a saved receiver secret as outdated after rotating', () => {
    const { webhook } = createAndRespond('Orders', ['order.created'], 'id-1');
    store.saveReceiverSecret(webhook, 'ABC').subscribe();
    http.expectOne(`${HOOKS_API_URL}/${webhook.receiverToken}/secret`).flush(null);

    let newSecret = '';
    store.rotateSecret('id-1').subscribe((secret) => (newSecret = secret));
    const request = http.expectOne(`${SUBSCRIPTIONS_URL}/id-1/rotate-secret`);
    expect(request.request.method).toBe('POST');
    request.flush({ secret: 'NEW' });

    expect(newSecret).toBe('NEW');
    expect(store.items()[0].receiverSecret).toBe('outdated');
  });

  it('leaves a missing receiver secret missing after rotating', () => {
    createAndRespond('Orders', ['order.created'], 'id-1');

    store.rotateSecret('id-1').subscribe();
    http.expectOne(`${SUBSCRIPTIONS_URL}/id-1/rotate-secret`).flush({ secret: 'NEW' });

    expect(store.items()[0].receiverSecret).toBe('missing');
  });

  it('deletes through the API and removes the webhook', () => {
    createAndRespond('Orders', ['order.created'], 'id-1');

    store.remove('id-1').subscribe();
    const request = http.expectOne(`${SUBSCRIPTIONS_URL}/id-1`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(store.items()).toEqual([]);
  });

  it('removes a webhook the API no longer has', () => {
    createAndRespond('Orders', ['order.created'], 'id-1');

    store.remove('id-1').subscribe();
    http
      .expectOne(`${SUBSCRIPTIONS_URL}/id-1`)
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(store.items()).toEqual([]);
  });

  it('keeps the webhook when deleting fails', () => {
    createAndRespond('Orders', ['order.created'], 'id-1');

    store.remove('id-1').subscribe({ error: () => undefined });
    http.expectOne(`${SUBSCRIPTIONS_URL}/id-1`).flush(null, { status: 500, statusText: 'Error' });

    expect(store.items().length).toBe(1);
  });
});
