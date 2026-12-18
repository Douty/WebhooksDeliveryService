import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Product } from '../models/product';
import { EVENTS_URL, OrderLine, toOrderLine } from './order-api';

export const CART_ITEM_ADDED = 'cart.item_added';
export const CART_ITEM_REMOVED = 'cart.item_removed';

export interface CartEvent {
  type: typeof CART_ITEM_ADDED | typeof CART_ITEM_REMOVED;
  payload: OrderLine & { cartQuantity: number };
}

export function createCartEvent(product: Product, before: number, after: number): CartEvent {
  return {
    type: after > before ? CART_ITEM_ADDED : CART_ITEM_REMOVED,
    payload: { ...toOrderLine(product, Math.abs(after - before)), cartQuantity: after },
  };
}

@Injectable({ providedIn: 'root' })
export class CartEvents {
  private readonly http = inject(HttpClient);

  quantityChanged(product: Product, before: number, after: number): void {
    this.http.post(EVENTS_URL, createCartEvent(product, before, after)).subscribe({
      error: (error: unknown) => console.warn('Failed to send cart event', error),
    });
  }
}
