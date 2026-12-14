import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map, Observable } from 'rxjs';
import { Product } from '../models/product';

export const EVENTS_URL = '/api/events';
export const ORDER_EVENT_TYPE = 'order.created';

export interface OrderLine {
  productId: number;
  name: string;
  quantity: number;
  price: number;
}

export interface OrderEvent {
  type: string;
  payload: {
    orderId: string;
    items: OrderLine[];
    total: number;
  };
}

export function toOrderLine(product: Product, quantity: number): OrderLine {
  return {
    productId: product.id,
    name: product.name,
    quantity,
    price: product.price,
  };
}

export function createOrderEvent(lines: OrderLine[]): OrderEvent {
  return {
    type: ORDER_EVENT_TYPE,
    payload: {
      orderId: crypto.randomUUID(),
      items: lines,
      total: lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
    },
  };
}

@Injectable({ providedIn: 'root' })
export class OrderApi {
  private readonly http = inject(HttpClient);

  placeOrder(lines: OrderLine[]): Observable<void> {
    return defer(() => this.http.post(EVENTS_URL, createOrderEvent(lines))).pipe(
      map(() => undefined),
    );
  }
}
