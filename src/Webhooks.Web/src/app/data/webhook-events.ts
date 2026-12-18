import { WebhookEventOption } from '../models/webhook';
import { CART_ITEM_ADDED, CART_ITEM_REMOVED } from '../services/cart-events';
import { ORDER_EVENT_TYPE } from '../services/order-api';

export const WEBHOOK_EVENTS: readonly WebhookEventOption[] = [
  { type: ORDER_EVENT_TYPE, label: 'Order submitted' },
  { type: CART_ITEM_ADDED, label: 'Item added to cart' },
  { type: CART_ITEM_REMOVED, label: 'Item removed from cart' },
];
