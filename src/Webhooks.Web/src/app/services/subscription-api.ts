import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { DeliveryPage } from '../models/delivery';

export const SUBSCRIPTIONS_URL = '/api/subscriptions';
export const DELIVERY_PAGE_SIZE = 100;

export interface SubscriptionResponse {
  id: string;
  url: string;
  eventTypes: string[];
  createdAt: string;
  isActive: boolean;
}

export interface CreateSubscriptionResponse {
  subscription: SubscriptionResponse;
  secret: string;
}

@Injectable({ providedIn: 'root' })
export class SubscriptionApi {
  private readonly http = inject(HttpClient);

  create(url: string, eventTypes: string[]): Observable<CreateSubscriptionResponse> {
    return this.http.post<CreateSubscriptionResponse>(SUBSCRIPTIONS_URL, { url, eventTypes });
  }

  rotateSecret(id: string): Observable<string> {
    return this.http
      .post<{ secret: string }>(`${SUBSCRIPTIONS_URL}/${id}/rotate-secret`, null)
      .pipe(map(({ secret }) => secret));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${SUBSCRIPTIONS_URL}/${id}`);
  }

  listDeliveries(id: string, cursor?: string): Observable<DeliveryPage> {
    let params = new HttpParams().set('limit', DELIVERY_PAGE_SIZE);
    if (cursor) {
      params = params.set('cursor', cursor);
    }
    return this.http.get<DeliveryPage>(`${SUBSCRIPTIONS_URL}/${id}/deliveries`, { params });
  }
}
