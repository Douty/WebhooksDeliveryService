import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Product } from '../../models/product';
import { Webhook } from '../../models/webhook';
import { CartStore } from '../../services/cart-store';
import { EVENTS_URL } from '../../services/order-api';
import { WebhookStore } from '../../services/webhook-store';
import { Cart } from './cart';

describe('Cart', () => {
  const mug: Product = { id: 1, name: 'Mug', description: '', price: 12 };
  const webhooks = signal<Webhook[]>([]);
  let fixture: ComponentFixture<Cart>;
  let cart: CartStore;
  let http: HttpTestingController;

  function checkoutButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.checkout');
  }

  function text(): string {
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  }

  beforeEach(async () => {
    webhooks.set([]);
    await TestBed.configureTestingModule({
      imports: [Cart],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WebhookStore, useValue: { items: webhooks.asReadonly() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Cart);
    cart = TestBed.inject(CartStore);
    http = TestBed.inject(HttpTestingController);
    cart.add(mug, 2);
    http.expectOne(EVENTS_URL).flush({});
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('sends the cart as an order and empties it once the order is accepted', async () => {
    checkoutButton().click();
    await fixture.whenStable();

    const request = http.expectOne(EVENTS_URL);
    expect(request.request.body.payload.items).toEqual([
      { productId: 1, name: 'Mug', quantity: 2, price: 12 },
    ]);
    expect(request.request.body.payload.total).toBe(24);
    expect(checkoutButton().disabled).toBe(true);
    expect(checkoutButton().textContent).toContain('Placing order');

    request.flush({}, { status: 202, statusText: 'Accepted' });
    await fixture.whenStable();

    expect(cart.items()).toEqual([]);
    expect(text()).toContain('Order placed for $24.00');
  });

  it('offers to show the deliveries once the order is placed', async () => {
    webhooks.set([{ id: 'sub-1' } as Webhook]);
    const watched = vi.fn();
    fixture.componentInstance.watchDeliveries.subscribe(watched);
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    dialog.close = vi.fn();

    checkoutButton().click();
    http.expectOne(EVENTS_URL).flush({});
    await fixture.whenStable();

    expect(checkoutButton().textContent).toContain('Watch deliveries');
    checkoutButton().click();

    expect(dialog.close).toHaveBeenCalled();
    expect(watched).toHaveBeenCalledOnce();
  });

  it('does not offer to show deliveries when there are no webhooks', async () => {
    checkoutButton().click();
    http.expectOne(EVENTS_URL).flush({});
    await fixture.whenStable();

    expect(text()).toContain('Order placed for $24.00');
    expect(checkoutButton()).toBeNull();
  });

  it('keeps the cart and shows an error when the order fails', async () => {
    checkoutButton().click();
    await fixture.whenStable();

    http.expectOne(EVENTS_URL).flush({}, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(cart.items().length).toBe(1);
    expect(text()).toContain("Couldn't place your order");
    expect(checkoutButton().disabled).toBe(false);
  });

  it('sends only one order when Checkout is clicked twice', async () => {
    checkoutButton().click();
    checkoutButton().click();
    await fixture.whenStable();

    http.expectOne(EVENTS_URL).flush({});
  });
});
