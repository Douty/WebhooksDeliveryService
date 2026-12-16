import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SUBSCRIPTIONS_URL } from '../../services/subscription-api';
import { WebhookStore } from '../../services/webhook-store';
import { WebhookEditor } from './webhook-editor';

describe('WebhookEditor', () => {
  let fixture: ComponentFixture<WebhookEditor>;
  let store: WebhookStore;
  let http: HttpTestingController;

  function query<T extends Element>(selector: string): T {
    return fixture.nativeElement.querySelector(selector);
  }

  function queryAll<T extends Element>(selector: string): T[] {
    return [...fixture.nativeElement.querySelectorAll(selector)];
  }

  function texts(selector: string): (string | undefined)[] {
    return queryAll(selector).map((element) => element.textContent?.trim());
  }

  async function typeName(name: string): Promise<void> {
    const input = query<HTMLInputElement>('.name-input');
    input.value = name;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function checkEvent(index: number): Promise<void> {
    queryAll<HTMLInputElement>('.event-option input')[index].click();
    await fixture.whenStable();
  }

  async function click(selector: string): Promise<void> {
    query<HTMLButtonElement>(selector).click();
    await fixture.whenStable();
  }

  async function respondCreated(id: string, secret = `secret-${id}`): Promise<void> {
    const request = http.expectOne(SUBSCRIPTIONS_URL);
    const { url, eventTypes } = request.request.body;
    request.flush(
      {
        subscription: { id, url, eventTypes, createdAt: '2026-12-14T18:00:00Z', isActive: true },
        secret,
      },
      { status: 201, statusText: 'Created' },
    );
    await fixture.whenStable();
  }

  async function createWebhook(name: string, id: string): Promise<void> {
    await typeName(name);
    await checkEvent(0);
    await click('.create');
    await respondCreated(id);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WebhookEditor],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(WebhookEditor);
    store = TestBed.inject(WebhookStore);
    http = TestBed.inject(HttpTestingController);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('offers every event option as a checkbox', () => {
    expect(texts('.event-name')).toEqual([
      'Order submitted',
      'Item added to cart',
      'Item removed from cart',
    ]);
  });

  it('shows both errors and sends nothing when the form is empty', async () => {
    await click('.create');

    expect(texts('.error')).toEqual(['Give the webhook a name.', 'Pick at least one event.']);
    expect(query('.name-input').getAttribute('aria-invalid')).toBe('true');
    http.expectNone(SUBSCRIPTIONS_URL);
  });

  it('registers the webhook, shows it with its URL and resets the form', async () => {
    await typeName('Order alerts');
    await checkEvent(0);
    await checkEvent(1);
    await click('.create');

    expect(query<HTMLButtonElement>('.create').disabled).toBe(true);
    expect(query('.create').textContent).toContain('Creating');
    await respondCreated('sub-1');

    const [webhook] = store.items();
    expect(webhook.id).toBe('sub-1');
    expect(webhook.eventTypes).toEqual(['order.created', 'cart.item_added']);
    expect(query('.url').textContent).toContain('/hooks/');
    expect(texts('.chip')).toEqual(['Order submitted', 'Item added to cart']);
    expect(query<HTMLInputElement>('.name-input').value).toBe('');
    expect(queryAll<HTMLInputElement>('.event-option input').some((box) => box.checked)).toBe(
      false,
    );
    expect(query<HTMLButtonElement>('.create').disabled).toBe(false);
  });

  it('shows the secret for the new webhook until it is dismissed', async () => {
    await createWebhook('Order alerts', 'sub-1');

    expect(query('.secret-value').textContent).toBe('secret-sub-1');

    await click('.dismiss');
    expect(query('.secret')).toBeNull();
  });

  it('only shows the secret of the most recently created webhook', async () => {
    await createWebhook('First', 'sub-1');
    await createWebhook('Second', 'sub-2');

    expect(queryAll('.secret').length).toBe(1);
    expect(query('.secret-value').textContent).toBe('secret-sub-2');
  });

  it('shows the API message and keeps the form when creating fails', async () => {
    await typeName('Order alerts');
    await checkEvent(0);
    await click('.create');

    http
      .expectOne(SUBSCRIPTIONS_URL)
      .flush(
        { errors: { Url: ['Url must be an absolute https URL.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();

    expect(texts('.error')).toEqual(['Url must be an absolute https URL.']);
    expect(query<HTMLInputElement>('.name-input').value).toBe('Order alerts');
    expect(store.items()).toEqual([]);
    expect(query<HTMLButtonElement>('.create').disabled).toBe(false);
  });

  it('sends only one request when Create is clicked twice', async () => {
    await typeName('Order alerts');
    await checkEvent(0);
    query<HTMLButtonElement>('.create').click();
    query<HTMLButtonElement>('.create').click();
    await fixture.whenStable();

    await respondCreated('sub-1');
  });
});
