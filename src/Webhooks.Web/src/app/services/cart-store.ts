import { computed, inject, Injectable, signal } from '@angular/core';
import { Product } from '../models/product';
import { clampWholeNumber } from '../utils/clamp-whole-number';
import { CartEvents } from './cart-events';

export interface CartItem {
  product: Product;
  quantity: number;
}

export const MAX_QUANTITY = 99;

export function clampQuantity(quantity: number): number {
  return clampWholeNumber(quantity, 1, MAX_QUANTITY);
}

@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly cartEvents = inject(CartEvents);
  private readonly itemList = signal<CartItem[]>([]);

  readonly items = this.itemList.asReadonly();
  readonly count = computed(() => this.items().reduce((sum, item) => sum + item.quantity, 0));
  readonly total = computed(() =>
    this.items().reduce((sum, item) => sum + item.product.price * item.quantity, 0),
  );

  add(product: Product, quantity: number): void {
    const before = this.quantityOf(product.id);
    const after = clampQuantity(before + quantity);
    if (after === before) {
      return;
    }

    this.itemList.update((items) =>
      before
        ? items.map((item) => (item.product.id === product.id ? { ...item, quantity: after } : item))
        : [...items, { product, quantity: after }],
    );
    this.cartEvents.quantityChanged(product, before, after);
  }

  setQuantity(productId: number, quantity: number): void {
    const existing = this.find(productId);
    if (existing) {
      this.add(existing.product, clampQuantity(quantity) - existing.quantity);
    }
  }

  remove(productId: number): void {
    const existing = this.find(productId);
    if (!existing) {
      return;
    }

    this.itemList.update((items) => items.filter((item) => item !== existing));
    this.cartEvents.quantityChanged(existing.product, existing.quantity, 0);
  }

  clear(): void {
    this.itemList.set([]);
  }

  private find(productId: number): CartItem | undefined {
    return this.items().find((item) => item.product.id === productId);
  }

  private quantityOf(productId: number): number {
    return this.find(productId)?.quantity ?? 0;
  }
}
