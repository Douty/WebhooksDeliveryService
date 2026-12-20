import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class OrderPlaced {
  private readonly placed = new Subject<void>();
  readonly placed$ = this.placed.asObservable();

  notify(): void {
    this.placed.next();
  }
}
