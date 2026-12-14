import { computed, Injectable, signal } from '@angular/core';
import { Product } from '../models/product';
import { clampWholeNumber } from '../utils/clamp-whole-number';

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
  private readonly itemList = signal<CartItem[]>([]);

  readonly items = this.itemList.asReadonly();
  readonly count = computed(() => this.items().reduce((sum, item) => sum + item.quantity, 0));
  readonly total = computed(() =>
    this.items().reduce((sum, item) => sum + item.product.price * item.quantity, 0),
  );

  add(product: Product, quantity: number): void {
    this.itemList.update((items) => {
      const existing = items.find((item) => item.product.id === product.id);
      if (!existing) {
        return [...items, { product, quantity: clampQuantity(quantity) }];
      }
      return items.map((item) =>
        item === existing ? { ...item, quantity: clampQuantity(item.quantity + quantity) } : item,
      );
    });
  }

  setQuantity(productId: number, quantity: number): void {
    this.itemList.update((items) =>
      items.map((item) =>
        item.product.id === productId ? { ...item, quantity: clampQuantity(quantity) } : item,
      ),
    );
  }

  remove(productId: number): void {
    this.itemList.update((items) => items.filter((item) => item.product.id !== productId));
  }

  clear(): void {
    this.itemList.set([]);
  }
}
