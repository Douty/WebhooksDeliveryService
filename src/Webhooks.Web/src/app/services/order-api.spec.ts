import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Product } from '../models/product';
import { createOrderEvent, EVENTS_URL, OrderApi, ORDER_EVENT_TYPE, toOrderLine } from './order-api';

describe('order events', () => {
  const mug: Product = { id: 1, name: 'Mug', description: '', price: 12 };
  const shirt: Product = { id: 2, name: 'Shirt', description: '', price: 25 };

  it('turns a product and quantity into an order line', () => {
    expect(toOrderLine(mug, 3)).toEqual({ productId: 1, name: 'Mug', quantity: 3, price: 12 });
  });

  it('builds an order.created event with a fresh id and the summed total', () => {
    const lines = [toOrderLine(mug, 2), toOrderLine(shirt, 1)];
    const first = createOrderEvent(lines);
    const second = createOrderEvent(lines);

    expect(first.type).toBe(ORDER_EVENT_TYPE);
    expect(first.payload.items).toEqual(lines);
    expect(first.payload.total).toBe(49);
    expect(first.payload.orderId).not.toBe(second.payload.orderId);
  });
});

describe('OrderApi', () => {
  let orders: OrderApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    orders = TestBed.inject(OrderApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts the order as an event to the backend', () => {
    const placed = vi.fn();
    orders.placeOrder([{ productId: 1, name: 'Mug', quantity: 2, price: 12 }]).subscribe(placed);

    const request = http.expectOne(EVENTS_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.type).toBe(ORDER_EVENT_TYPE);
    expect(request.request.body.payload.total).toBe(24);

    request.flush({}, { status: 202, statusText: 'Accepted' });
    expect(placed).toHaveBeenCalled();
  });

  it('only sends when subscribed to', () => {
    orders.placeOrder([]);
    http.expectNone(EVENTS_URL);
  });
});
