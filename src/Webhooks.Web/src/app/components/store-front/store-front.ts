import { CurrencyPipe } from '@angular/common';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { PRODUCTS } from '../../data/products';
import { CursorShine } from '../../directives/cursor-shine';
import { Product } from '../../models/product';
import { CartStore, clampQuantity, MAX_QUANTITY } from '../../services/cart-store';
import { WebhookReminder } from '../../services/webhook-reminder';
import { BatchOrderBar } from '../batch-order-bar/batch-order-bar';
import { Cart } from '../cart/cart';
import { DeliveryConsole } from '../delivery-console/delivery-console';
import { GlassContainer } from '../glass-container/glass-container';
import { InfoTip } from '../info-tip/info-tip';
import { WebhookEditor } from '../webhook-editor/webhook-editor';
import { WebhookReminderDialog } from '../webhook-reminder-dialog/webhook-reminder-dialog';

@Component({
  imports: [
    BatchOrderBar,
    Cart,
    CurrencyPipe,
    CursorShine,
    DeliveryConsole,
    GlassContainer,
    InfoTip,
    WebhookEditor,
    WebhookReminderDialog,
  ],
  selector: 'app-store-front',
  styleUrl: './store-front.scss',
  templateUrl: './store-front.html',
})
export class StoreFront {
  protected readonly products = signal<readonly Product[]>(PRODUCTS);

  protected readonly maxQuantity = MAX_QUANTITY;
  private readonly cart = inject(CartStore);
  private readonly reminder = inject(WebhookReminder);
  private readonly quantities = signal<Record<number, number>>({});
  private readonly deliveryConsole = viewChild.required<DeliveryConsole, ElementRef<HTMLElement>>(
    DeliveryConsole,
    { read: ElementRef },
  );

  protected quantityOf(productId: number): number {
    return this.quantities()[productId] ?? 1;
  }

  protected changeQuantity(productId: number, change: number): void {
    this.setQuantity(productId, this.quantityOf(productId) + change);
  }

  protected enterQuantity(productId: number, input: HTMLInputElement): void {
    input.value = String(this.setQuantity(productId, input.valueAsNumber));
  }

  protected addToCart(product: Product): void {
    this.reminder.remindBefore(() => {
      this.cart.add(product, this.quantityOf(product.id));
      this.setQuantity(product.id, 1);
    });
  }

  protected showDeliveries(): void {
    this.deliveryConsole().nativeElement.scrollIntoView({ block: 'nearest' });
  }

  private setQuantity(productId: number, value: number): number {
    const quantity = clampQuantity(value);
    this.quantities.update((quantities) => ({ ...quantities, [productId]: quantity }));
    return quantity;
  }
}
