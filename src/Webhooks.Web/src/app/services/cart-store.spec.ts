import { TestBed } from '@angular/core/testing';
import { Product } from '../models/product';
import { CartStore, MAX_QUANTITY } from './cart-store';

describe('CartStore', () => {
  const mug: Product = { id: 1, name: 'Mug', description: '', price: 12 };
  const shirt: Product = { id: 2, name: 'Shirt', description: '', price: 25 };
  let cart: CartStore;

  beforeEach(() => {
    cart = TestBed.inject(CartStore);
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
});
