import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Product } from '../models/product';
import { CART_ITEM_ADDED, CART_ITEM_REMOVED, createCartEvent } from './cart-events';
import { CartStore, MAX_QUANTITY } from './cart-store';
import { EVENTS_URL } from './order-api';

describe('CartStore', () => {
  const mug: Product = { id: 1, name: 'Mug', description: '', price: 12 };
  const shirt: Product = { id: 2, name: 'Shirt', description: '', price: 25 };
  let cart: CartStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    cart = TestBed.inject(CartStore);
    http = TestBed.inject(HttpTestingController);
  });

  it('starts empty', () => {
    expect(cart.items()).toEqual([]);
    expect(cart.count()).toBe(0);
    expect(cart.total()).toBe(0);
  });

  it('adds a new product as its own line', () => {
    cart.add(mug, 2);
    cart.add(shirt, 1);

    expect(cart.items()).toEqual([
      { product: mug, quantity: 2 },
      { product: shirt, quantity: 1 },
    ]);
    expect(cart.count()).toBe(3);
    expect(cart.total()).toBe(49);
  });

  it('merges a product that is already in the cart', () => {
    cart.add(mug, 2);
    cart.add(mug, 3);

    expect(cart.items()).toEqual([{ product: mug, quantity: 5 }]);
  });

  it('keeps quantities between 1 and the maximum', () => {
    cart.add(mug, MAX_QUANTITY);
    cart.add(mug, 5);
    expect(cart.items()[0].quantity).toBe(MAX_QUANTITY);

    cart.setQuantity(mug.id, 0);
    expect(cart.items()[0].quantity).toBe(1);
  });

  it('removes a product and clears the cart', () => {
    cart.add(mug, 1);
    cart.add(shirt, 1);

    cart.remove(mug.id);
    expect(cart.items()).toEqual([{ product: shirt, quantity: 1 }]);

    cart.clear();
    expect(cart.items()).toEqual([]);
  });

  it('sends a cart event for each quantity change', () => {
    cart.add(mug, 2);
    cart.setQuantity(mug.id, 5);
    cart.setQuantity(mug.id, 5);
    cart.remove(mug.id);

    const bodies = http.match(EVENTS_URL).map((request) => request.request.body);
    expect(bodies).toEqual([
      createCartEvent(mug, 0, 2),
      createCartEvent(mug, 2, 5),
      createCartEvent(mug, 5, 0),
    ]);
    expect(bodies.map((body) => body.type)).toEqual([
      CART_ITEM_ADDED,
      CART_ITEM_ADDED,
      CART_ITEM_REMOVED,
    ]);
    expect(bodies[2].payload).toEqual({ productId: 1, name: 'Mug', quantity: 5, price: 12, cartQuantity: 0 });
  });
});
