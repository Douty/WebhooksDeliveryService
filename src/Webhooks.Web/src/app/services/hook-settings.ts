import { inject, Injectable, signal } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { HookReceiverApi } from './hook-receiver-api';

@Injectable({ providedIn: 'root' })
export class HookSettings {
  private readonly receiver = inject(HookReceiverApi);
  private readonly configuredBaseUrl = signal<string | null>(null);

  readonly baseUrl = this.configuredBaseUrl.asReadonly();

  load(): Observable<void> {
    return this.receiver.settings().pipe(
      map(({ baseUrl }) => this.configuredBaseUrl.set(baseUrl)),
      catchError(() => of(undefined)),
    );
  }
}
