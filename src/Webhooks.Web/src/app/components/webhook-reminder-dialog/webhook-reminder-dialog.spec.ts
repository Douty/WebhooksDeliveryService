import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HOOKS_API_URL } from '../../services/hook-receiver-api';
import { SUBSCRIPTIONS_URL } from '../../services/subscription-api';
import { WebhookReminder } from '../../services/webhook-reminder';
import { WebhookStore } from '../../services/webhook-store';
import { DEFAULT_WEBHOOK_NAME, WebhookReminderDialog } from './webhook-reminder-dialog';

describe('WebhookReminderDialog', () => {
  let fixture: ComponentFixture<WebhookReminderDialog>;
  let store: WebhookStore;
  let http: HttpTestingController;
  let action: ReturnType<typeof vi.fn<() => void>>;

  function query<T extends Element>(selector: string): T {
    return fixture.nativeElement.querySelector(selector);
  }

  async function clickCreateForMe(): Promise<void> {
    const button = [...fixture.nativeElement.querySelectorAll('.actions button')].find(
      (element: HTMLButtonElement) => element.textContent?.includes('Create one for me'),
    ) as HTMLButtonElement;
    button.click();
    await fixture.whenStable();
  }

  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WebhookReminderDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(WebhookReminderDialog);
    store = TestBed.inject(WebhookStore);
    http = TestBed.inject(HttpTestingController);
    action = vi.fn<() => void>();
    TestBed.inject(WebhookReminder).remindBefore(action);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('creates a webhook for every event and saves its secret for the receiver', async () => {
    await clickCreateForMe();

    const create = http.expectOne(SUBSCRIPTIONS_URL);
    const { url, eventTypes } = create.request.body;
    expect(eventTypes).toEqual(['order.created', 'cart.item_added', 'cart.item_removed']);
    create.flush(
      {
        subscription: {
          id: 'sub-1',
          url,
          eventTypes,
          createdAt: '2026-12-14T18:00:00Z',
          isActive: true,
        },
        secret: 'secret-sub-1',
      },
      { status: 201, statusText: 'Created' },
    );
    await fixture.whenStable();

    const [webhook] = store.items();
    const save = http.expectOne(`${HOOKS_API_URL}/${webhook.receiverToken}/secret`);
    expect(save.request.body).toEqual({ secret: 'secret-sub-1' });
    expect(action).not.toHaveBeenCalled();
    save.flush(null);
    await fixture.whenStable();
    await vi.waitFor(() => expect(action).toHaveBeenCalledOnce());

    expect(store.items()[0]).toEqual(
      expect.objectContaining({ name: DEFAULT_WEBHOOK_NAME, receiverSecret: 'saved' }),
    );
    expect(query<HTMLDialogElement>('dialog').open).toBe(false);
  });

  it('stays open with an error when creating fails', async () => {
    await clickCreateForMe();

    http.expectOne(SUBSCRIPTIONS_URL).flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(query('.error')).not.toBeNull();
    expect(query<HTMLDialogElement>('dialog').open).toBe(true);
  });
});
