import { Directive, signal } from '@angular/core';

@Directive({
  selector: '[appCursorShine]',
  host: {
    '(pointermove)': 'track($event)',
    '[style.--shine-x.px]': 'x()',
    '[style.--shine-y.px]': 'y()',
  },
})
export class CursorShine {
  protected readonly x = signal(0);
  protected readonly y = signal(0);

  protected track(event: PointerEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.x.set(event.clientX - rect.left);
    this.y.set(event.clientY - rect.top);
  }
}
