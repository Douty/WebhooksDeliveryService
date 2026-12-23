export type DeliveryStatus = 'Pending' | 'Succeeded' | 'Failed';

export interface Delivery {
  id: string;
  eventId: string;
  subscriptionId: string;
  eventType: string;
  status: DeliveryStatus;
  attemptCount: number;
  nextAttemptAt: string;
  lastAttemptAt: string | null;
  lastStatusCode: number | null;
  lastError: string | null;
}

export interface DeliveryPage {
  items: Delivery[];
  nextCursor: string | null;
}

export interface DeliveryPayload {
  requestHeaders: string | null;
  requestBody: string | null;
  responseBody: string | null;
  durationMs: number | null;
}
