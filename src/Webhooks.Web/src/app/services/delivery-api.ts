import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DeliveryPayload } from '../models/delivery';

export const DELIVERIES_URL = '/api/deliveries';

@Injectable({ providedIn: 'root' })
export class DeliveryApi {
  private readonly http = inject(HttpClient);

  payload(deliveryId: string): Observable<DeliveryPayload> {
    return this.http.get<DeliveryPayload>(`${DELIVERIES_URL}/${deliveryId}/payload`);
  }
}
