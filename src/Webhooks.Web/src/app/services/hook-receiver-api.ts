import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export const HOOKS_API_URL = '/api/hooks';

@Injectable({ providedIn: 'root' })
export class HookReceiverApi {
  private readonly http = inject(HttpClient);

  setSecret(token: string, secret: string): Observable<void> {
    return this.http.put<void>(`${HOOKS_API_URL}/${token}/secret`, { secret });
  }
}
