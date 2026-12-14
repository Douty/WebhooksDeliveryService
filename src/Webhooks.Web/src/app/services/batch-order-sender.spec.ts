import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Product } from '../models/product';
import {
  BatchOrderSender,
  createRandomOrderLines,
  MAX_RANDOM_QUANTITY,
} from './batch-order-sender';
import { EVENTS_URL, ORDER_EVENT_TYPE } from './order-api';

describe('createRandomOrderLines', () => {
  const products: Product[] = [
    { id: 1, name: 'Mug', description: '', price: 12 },
    { id: 2, name: 'Shirt', description: '', price: 25 },
    { id: 3, name: 'Hat', description: '', price: 18 },
    { id: 4, name: 'Socks', description: '', price: 8 },
    { id: 5, name: 'Bag', description: '', price: 40 },
  ];

  it('picks between one and every product, each at most once', () => {
    for (let i = 0; i < 50; i++) {
      const lines = createRandomOrderLines(products);
      const productIds = lines.map((line) => line.productId);

      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(products.length);
      expect(new Set(productIds).size).toBe(lines.length);
    }
  });

  it('gives each line a quantity between 1 and the random maximum', () => {
    for (let i = 0; i < 50; i++) {
      for (const line of createRandomOrderLines(products)) {
        expect(line.quantity).toBeGreaterThanOrEqual(1);
        expect(line.quantity).toBeLessThanOrEqual(MAX_RANDOM_QUANTITY);
      }
    }
  });

  it('can reach both ends of the range', () => {
    const lowest = createRandomOrderLines(products, () => 0);
    const highest = createRandomOrderLines(products, () => 0.999);

    expect(lowest).toEqual([{ productId: 1, name: 'Mug', quantity: 1, price: 12 }]);
    expect(highest.length).toBe(products.length);
    expect(highest.every((line) => line.quantity === MAX_RANDOM_QUANTITY)).toBe(true);
  });
});

describe('BatchOrderSender', () => {
  let sender: BatchOrderSender;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    sender = TestBed.inject(BatchOrderSender);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('sends one order per tick at the chosen rate', () => {
    sender.start(3, 2);
    vi.advanceTimersByTime(0);
    expect(http.match(EVENTS_URL).length).toBe(1);

    vi.advanceTimersByTime(500);
    expect(http.match(EVENTS_URL).length).toBe(1);

    vi.advanceTimersByTime(500);
    expect(http.match(EVENTS_URL).length).toBe(1);

    vi.advanceTimersByTime(5000);
    expect(http.match(EVENTS_URL).length).toBe(0);
  });

  it('counts successes and failures and finishes when every order is answered', () => {
    sender.start(3, 10);
    vi.advanceTimersByTime(250);

    const requests = http.match(EVENTS_URL);
    expect(requests.length).toBe(3);
    expect(requests.every((request) => request.request.method === 'POST')).toBe(true);
    expect(requests[0].request.body.type).toBe(ORDER_EVENT_TYPE);

    requests[0].flush({}, { status: 202, statusText: 'Accepted' });
    requests[1].flush({}, { status: 202, statusText: 'Accepted' });
    expect(sender.status()).toBe('sending');

    requests[2].flush({}, { status: 500, statusText: 'Server Error' });

    expect(sender.succeeded()).toBe(2);
    expect(sender.failed()).toBe(1);
    expect(sender.completed()).toBe(3);
    expect(sender.status()).toBe('done');
  });

  it('counts an order that cannot be built as failed instead of getting stuck', () => {
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
      throw new Error('randomUUID needs a secure context');
    });

    sender.start(2, 10);
    vi.advanceTimersByTime(200);

    expect(sender.failed()).toBe(2);
    expect(sender.status()).toBe('done');
    vi.restoreAllMocks();
  });

  it('stops sending when stopped', () => {
    sender.start(10, 1);
    vi.advanceTimersByTime(0);
    http.match(EVENTS_URL).forEach((request) => request.flush({}));

    sender.stop();
    vi.advanceTimersByTime(10_000);

    expect(http.match(EVENTS_URL).length).toBe(0);
    expect(sender.status()).toBe('stopped');
    expect(sender.completed()).toBe(1);
  });
});
