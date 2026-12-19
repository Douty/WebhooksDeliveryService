import { Component, ElementRef, input, viewChild } from '@angular/core';

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 8;

let nextId = 0;

@Component({
  selector: 'app-info-tip',
  styleUrl: './info-tip.scss',
  templateUrl: './info-tip.html',
})
export class InfoTip {
  readonly text = input.required<string>();
  readonly label = input('What is this?');

  protected readonly id = `info-tip-${nextId++}`;

  private readonly bubble = viewChild.required<ElementRef<HTMLElement>>('bubble');

  protected show(trigger: HTMLElement): void {
    const bubble = this.bubble().nativeElement;
    if (!bubble.matches(':popover-open')) {
      bubble.showPopover();
    }

    const anchor = trigger.getBoundingClientRect();
    const size = bubble.getBoundingClientRect();
    const maxLeft = window.innerWidth - size.width - VIEWPORT_MARGIN;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(anchor.left + anchor.width / 2 - size.width / 2, maxLeft),
    );
    const below = anchor.bottom + TRIGGER_GAP;
    const fitsBelow = below + size.height <= window.innerHeight - VIEWPORT_MARGIN;
    const top = fitsBelow ? below : anchor.top - TRIGGER_GAP - size.height;

    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
  }

  protected hide(): void {
    const bubble = this.bubble().nativeElement;
    if (bubble.matches(':popover-open')) {
      bubble.hidePopover();
    }
  }
}
