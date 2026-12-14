import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, defer, map, mergeMap, Observable, of, Subscription, take, timer } from 'rxjs';
import { PRODUCTS } from '../data/products';
import { Product } from '../models/product';
import { OrderApi, OrderLine, toOrderLine } from './order-api';

export const MAX_BATCH_SIZE = 1000;
export const MAX_ORDERS_PER_SECOND = 50;
export const MAX_RANDOM_QUANTITY = 20;

export type BatchStatus = 'idle' | 'sending' | 'done' | 'stopped';

function randomWholeNumber(min: number, max: number, random: () => number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function createRandomOrderLines(
  products: readonly Product[],
  random: () => number = Math.random,
): OrderLine[] {
  const remaining = [...products];
  const lineCount = randomWholeNumber(1, remaining.length, random);
  const lines: OrderLine[] = [];

  for (let line = 0; line < lineCount; line++) {
    const index = randomWholeNumber(0, remaining.length - 1, random);
    const [product] = remaining.splice(index, 1);
    lines.push(toOrderLine(product, randomWholeNumber(1, MAX_RANDOM_QUANTITY, random)));
  }

  return lines;
}

@Injectable({ providedIn: 'root' })
export class BatchOrderSender {
  private readonly orders = inject(OrderApi);
  private activeRun: Subscription | null = null;

  readonly status = signal<BatchStatus>('idle');
  readonly total = signal(0);
  readonly succeeded = signal(0);
  readonly failed = signal(0);
  readonly completed = computed(() => this.succeeded() + this.failed());

  start(count: number, ordersPerSecond: number, products: readonly Product[] = PRODUCTS): void {
    this.activeRun?.unsubscribe();
    this.total.set(count);
    this.succeeded.set(0);
    this.failed.set(0);
    this.status.set('sending');

    this.activeRun = timer(0, 1000 / ordersPerSecond)
      .pipe(
        take(count),
        mergeMap(() => this.sendRandomOrder(products)),
      )
      .subscribe({
        next: (accepted) => this.recordResult(accepted),
        complete: () => this.finish('done'),
      });
  }

  stop(): void {
    if (!this.activeRun) {
      return;
    }
    this.activeRun.unsubscribe();
    this.finish('stopped');
  }

  private sendRandomOrder(products: readonly Product[]): Observable<boolean> {
    return defer(() => this.orders.placeOrder(createRandomOrderLines(products))).pipe(
      map(() => true),
      catchError(() => of(false)),
    );
  }

  private recordResult(accepted: boolean): void {
    if (accepted) {
      this.succeeded.update((count) => count + 1);
    } else {
      this.failed.update((count) => count + 1);
    }
  }

  private finish(status: 'done' | 'stopped'): void {
    this.activeRun = null;
    this.status.set(status);
  }
}
