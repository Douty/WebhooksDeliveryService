import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { createWaveRenderer } from '../../gpu/create-wave-renderer';
import { WaveRenderer } from '../../gpu/wave-renderer';
import { BatchOrderSender } from '../../services/batch-order-sender';
import { OrderPlaced } from '../../services/order-placed';

@Component({
  imports: [],
  selector: 'app-wave-background',
  styleUrl: './wave-background.scss',
  templateUrl: './wave-background.html',
  host: { '[class.no-gpu]': 'gpuUnavailable()' },
})
export class WaveBackground {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly gpuUnavailable = signal(false);
  private readonly batch = inject(BatchOrderSender);
  private readonly renderer = signal<WaveRenderer | null>(null);
  private destroyed = false;

  constructor() {
    afterNextRender(() => this.startRenderer());
    effect(() => this.renderer()?.setBoosted(this.batch.status() === 'sending'));
    inject(OrderPlaced)
      .placed$.pipe(takeUntilDestroyed())
      .subscribe(() => this.renderer()?.celebrateOrder());
    inject(DestroyRef).onDestroy(() => this.stopRenderer());
  }

  private async startRenderer(): Promise<void> {
    const renderer = await this.createRenderer();
    if (this.destroyed) renderer?.destroy();
    else if (!renderer) this.gpuUnavailable.set(true);
    else this.renderer.set(renderer);
  }

  private async createRenderer(): Promise<WaveRenderer | null> {
    try {
      return await createWaveRenderer(this.canvas().nativeElement);
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  private stopRenderer(): void {
    this.destroyed = true;
    this.renderer()?.destroy();
  }
}
