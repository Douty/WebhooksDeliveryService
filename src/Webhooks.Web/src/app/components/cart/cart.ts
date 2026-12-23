import { CurrencyPipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CursorShine } from '../../directives/cursor-shine';
import { CartStore, MAX_QUANTITY } from '../../services/cart-store';
import { OrderApi, toOrderLine } from '../../services/order-api';
import { OrderPlaced } from '../../services/order-placed';
import { WebhookStore } from '../../services/webhook-store';
import { GlassContainer } from '../glass-container/glass-container';
import { InfoTip } from '../info-tip/info-tip';

type CheckoutState = 'idle' | 'placing' | 'failed';

@Component({
  imports: [CurrencyPipe, CursorShine, GlassContainer, InfoTip],
  selector: 'app-cart',
  styleUrl: './cart.scss',
  templateUrl: './cart.html',
})
export class Cart {
  readonly watchDeliveries = output<void>();

  protected readonly cart = inject(CartStore);
  protected readonly maxQuantity = MAX_QUANTITY;
  protected readonly placedOrderTotal = signal<number | null>(null);
  protected readonly checkoutState = signal<CheckoutState>('idle');
  protected readonly placing = computed(() => this.checkoutState() === 'placing');
  protected readonly itemCountLabel = computed(() => {
    const count = this.cart.count();
    return count === 1 ? '1 item' : `${count} items`;
  });
  protected readonly canWatchDeliveries = computed(
    () =>
      !this.cart.items().length &&
      this.placedOrderTotal() !== null &&
      this.webhooks.items().length > 0,
  );
  private readonly webhooks = inject(WebhookStore);
  private readonly orders = inject(OrderApi);
  private readonly orderPlaced = inject(OrderPlaced);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected open(): void {
    this.placedOrderTotal.set(null);
    if (this.checkoutState() === 'failed') {
      this.checkoutState.set('idle');
    }
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected closeAndWatch(): void {
    this.close();
    this.watchDeliveries.emit();
  }

  protected closeOnBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) {
      this.close();
    }
  }

  protected checkout(): void {
    if (this.placing()) {
      return;
    }

    const lines = this.cart.items().map((item) => toOrderLine(item.product, item.quantity));
    const total = this.cart.total();
    this.checkoutState.set('placing');

    this.orders
      .placeOrder(lines)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cart.clear();
          this.placedOrderTotal.set(total);
          this.checkoutState.set('idle');
          this.orderPlaced.notify();
        },
        error: () => this.checkoutState.set('failed'),
      });
  }
}
