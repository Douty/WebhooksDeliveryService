import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { WaveRenderer } from '../../gpu/wave-renderer';

@Component({
  imports: [],
  selector: 'app-wave-background',
  styleUrl: './wave-background.scss',
  templateUrl: './wave-background.html',
  host: { '[class.no-gpu]': 'webGpuUnavailable()' },
})
export class WaveBackground {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly webGpuUnavailable = signal(false);
  private renderer: WaveRenderer | null = null;
  private destroyed = false;

  constructor() {
    afterNextRender(() => this.startRenderer());
    inject(DestroyRef).onDestroy(() => this.stopRenderer());
  }

  private async startRenderer(): Promise<void> {
    this.renderer = await this.createRenderer();
    if (this.destroyed) this.renderer?.destroy();
    else if (!this.renderer) this.webGpuUnavailable.set(true);
  }

  private async createRenderer(): Promise<WaveRenderer | null> {
    try {
      return await WaveRenderer.create(this.canvas().nativeElement);
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  private stopRenderer(): void {
    this.destroyed = true;
    this.renderer?.destroy();
  }
}
