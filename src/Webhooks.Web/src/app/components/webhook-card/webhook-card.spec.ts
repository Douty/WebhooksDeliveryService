import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Webhook } from '../../models/webhook';
import { HOOKS_API_URL } from '../../services/hook-receiver-api';
import { SUBSCRIPTIONS_URL } from '../../services/subscription-api';
import { WebhookStore } from '../../services/webhook-store';
import { WebhookCard } from './webhook-card';

const SECRET = '0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF';

describe('WebhookCard', () => {
  let fixture: ComponentFixture<WebhookCard>;
  let store: WebhookStore;
  let http: HttpTestingController;

  function query<T extends Element>(selector: string): T {
    return fixture.nativeElement.querySelector(selector);
  }

  function text(selector: string): string | undefined {
    return query(selector)?.textContent?.trim();
  }

  async function click(selector: string): Promise<void> {
    query<HTMLButtonElement>(selector).click();
    await fixture.whenStable();
  }

  async function typeSecret(secret: string): Promise<void> {
    const input = query<HTMLInputElement>('.secret-input');
    input.value = secret;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function saveSecret(secret = SECRET): Promise<void> {
    await typeSecret(secret);
    await click('.save-secret');
    http.expectOne(`${HOOKS_API_URL}/${webhook().receiverToken}/secret`).flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    await fixture.whenStable();
  }

  async function rotate(newSecret = 'NEW-SECRET'): Promise<void> {
    await click('.rotate');
    await click('.confirm-rotate');
    http.expectOne(`${SUBSCRIPTIONS_URL}/sub-1/rotate-secret`).flush({ secret: newSecret });
    await fixture.whenStable();
  }

  function webhook(): Webhook {
    return store.items()[0];
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WebhookCard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    store = TestBed.inject(WebhookStore);
    http = TestBed.inject(HttpTestingController);

    store.create('Order alerts', ['order.created']).subscribe();
    const request = http.expectOne(SUBSCRIPTIONS_URL);
    request.flush({
      subscription: {
        id: 'sub-1',
        url: request.request.body.url,
        eventTypes: ['order.created'],
        createdAt: '2026-12-14T18:00:00Z',
        isActive: true,
      },
      secret: 'FIRST-SECRET',
    });

    fixture = TestBed.createComponent(WebhookCard);
    fixture.componentRef.setInput('webhook', webhook());
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  function syncWebhookInput(): Promise<void> {
    fixture.componentRef.setInput('webhook', webhook());
    return fixture.whenStable();
  }

  it('shows the name, event labels and URL', () => {
    expect(text('.webhook-name')).toBe('Order alerts');
    expect(text('.chip')).toBe('Order submitted');
    expect(text('.url')).toContain(`/hooks/${webhook().receiverToken}`);
  });

  it('shows a new secret passed in until it is dismissed', async () => {
    fixture.componentRef.setInput('newSecret', 'FIRST-SECRET');
    await fixture.whenStable();
    expect(text('.secret-value')).toBe('FIRST-SECRET');

    await click('.dismiss');
    expect(query('.secret')).toBeNull();
  });

  it('saves the receiver secret and then shows that signatures are checked', async () => {
    await typeSecret(`  ${SECRET}  `);
    await click('.save-secret');

    const request = http.expectOne(`${HOOKS_API_URL}/${webhook().receiverToken}/secret`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ secret: SECRET });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await syncWebhookInput();

    expect(webhook().receiverSecret).toBe('saved');
    expect(query('.secret-form')).toBeNull();
    expect(text('.checking')).toContain('Checking signatures');
  });

  it('shows the API message when the secret is rejected', async () => {
    await typeSecret('not-a-secret');
    await click('.save-secret');

    http
      .expectOne(`${HOOKS_API_URL}/${webhook().receiverToken}/secret`)
      .flush(
        { errors: { Secret: ['Secret must be the 64-character key.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();

    expect(text('.error')).toBe('Secret must be the 64-character key.');
    expect(webhook().receiverSecret).toBe('missing');
  });

  it('asks before rotating and sends nothing when cancelled', async () => {
    await click('.rotate');
    expect(text('.confirm-text')).toContain('Replace the secret?');

    await click('.cancel-rotate');
    expect(query('.rotate')).toBeTruthy();
    http.expectNone(`${SUBSCRIPTIONS_URL}/sub-1/rotate-secret`);
  });

  it('shows the new secret after rotating', async () => {
    await rotate('NEW-SECRET');

    expect(text('.secret-value')).toBe('NEW-SECRET');
  });

  it('warns that the receiver needs the new secret after rotating', async () => {
    await saveSecret();
    await syncWebhookInput();

    await rotate();
    await syncWebhookInput();

    expect(webhook().receiverSecret).toBe('outdated');
    expect(text('.receiver-warning')).toContain('The secret was rotated');
    expect(query('.secret-input')).toBeTruthy();
  });

  it('explains when rotating fails', async () => {
    await click('.rotate');
    await click('.confirm-rotate');
    http
      .expectOne(`${SUBSCRIPTIONS_URL}/sub-1/rotate-secret`)
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(text('.error')).toBe("Couldn't reach the webhooks API. Is it running?");
    expect(query('.secret')).toBeNull();
  });

  it('deletes through the API', async () => {
    await click('.remove');

    const request = http.expectOne(`${SUBSCRIPTIONS_URL}/sub-1`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(store.items()).toEqual([]);
  });

  it('keeps the webhook and explains when deleting fails', async () => {
    await click('.remove');

    http
      .expectOne(`${SUBSCRIPTIONS_URL}/sub-1`)
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(store.items().length).toBe(1);
    expect(text('.error')).toBe("Couldn't reach the webhooks API. Is it running?");
  });
});
