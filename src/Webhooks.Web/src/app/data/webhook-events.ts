import { WebhookEventOption } from '../models/webhook';
import { ORDER_EVENT_TYPE } from '../services/order-api';

export const WEBHOOK_EVENTS: readonly WebhookEventOption[] = [
  { type: ORDER_EVENT_TYPE, label: 'Order submitted' },
  { type: 'cart.item_added', label: 'Item added to cart' },
  { type: 'cart.item_removed', label: 'Item removed from cart' },
];
