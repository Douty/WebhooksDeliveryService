import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export const SUBSCRIPTIONS_URL = '/api/subscriptions';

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
}
