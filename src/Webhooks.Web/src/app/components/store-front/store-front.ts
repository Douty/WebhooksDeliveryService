import { CurrencyPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { CursorShine } from '../../directives/cursor-shine';
import { GlassContainer } from '../glass-container/glass-container';

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
}

interface Order {
  productId: number;
  quantity: number;
  total: number;
}

@Component({
  imports: [CurrencyPipe, CursorShine, GlassContainer],
  selector: 'app-store-front',
  styleUrl: './store-front.scss',
  templateUrl: './store-front.html',
})
export class StoreFront {
  protected readonly products = signal<Product[]>([
    { id: 1, name: 'A really cool computer', description: "This computer can run all advanced tasks you need it to...", price: 1000 },
    { id: 2, name: 'Keyboard', description: "Type emails efficiently with buttery smooth keystrokes...in style", price: 250 },
    { id: 3, name: '2x32 GB DDR5 RAM', description: "Enough ram to run some AI models", price: 1500 },
    { id: 4, name: 'Power Supply', description: "Steady, quiet power for every part in your build...with room to upgrade", price: 500 },
    { id: 5, name: 'Monitor', description: "Crisp colors and buttery smooth motion for work, games and everything in between", price: 500 },


  ]);

  protected readonly maxQuantity = 99;
  protected readonly lastOrder = signal<Order | null>(null);
  private readonly quantities = signal<Record<number, number>>({});

  protected quantityOf(productId: number): number {
    return this.quantities()[productId] ?? 1;
  }

  protected changeQuantity(productId: number, change: number): void {
    this.setQuantity(productId, this.quantityOf(productId) + change);
  }

  protected enterQuantity(productId: number, input: HTMLInputElement): void {
    const quantity = this.setQuantity(productId, Math.round(input.valueAsNumber) || 1);
    input.value = String(quantity);
  }

  protected buy(product: Product): void {
    const quantity = this.quantityOf(product.id);
    this.lastOrder.set({ productId: product.id, quantity, total: product.price * quantity });
  }

  private setQuantity(productId: number, value: number): number {
    const quantity = Math.min(this.maxQuantity, Math.max(1, value));
    this.quantities.update((quantities) => ({ ...quantities, [productId]: quantity }));
    return quantity;
  }
}
