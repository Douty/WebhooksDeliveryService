import { formatDate } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { WEBHOOK_EVENTS } from '../../data/webhook-events';
import { DeliveryPayload } from '../../models/delivery';
import { DeliveryLogEntry } from '../../services/delivery-feed';

export type StepState = 'done' | 'failed' | 'skipped';

export interface DeliveryStep {
  label: string;
  detail: string;
  state: StepState;
}

const SIGNATURE_STEPS: Record<string, DeliveryStep> = {
  Verified: { label: 'Verified', detail: 'Signature matches', state: 'done' },
  NoSecret: {
    label: 'Signature not checked',
    detail: 'Save the signing secret on the webhook to check it',
    state: 'skipped',
  },
  MissingHeaders: { label: 'Rejected', detail: 'Signature headers missing', state: 'failed' },
  TimestampOutOfRange: { label: 'Rejected', detail: 'Message too old', state: 'failed' },
  InvalidSignature: { label: 'Rejected', detail: 'Signature does not match', state: 'failed' },
};

function responseStep(entry: DeliveryLogEntry, durationMs: number | null): DeliveryStep {
  if (entry.statusCode === null) {
    return { label: 'No response', detail: entry.error ?? 'Unknown error', state: 'failed' };
  }
  const duration = durationMs === null ? '' : ` in ${durationMs || 'under 1'} ms`;
  return {
    label: 'Response received',
    detail: `HTTP ${entry.statusCode}${duration}`,
    state: entry.kind === 'delivered' ? 'done' : 'failed',
  };
}

function signatureStep(responseBody: string | null): DeliveryStep | undefined {
  try {
    return SIGNATURE_STEPS[JSON.parse(responseBody ?? '')?.signature];
  } catch {
    return undefined;
  }
}

function retryStep(entry: DeliveryLogEntry): DeliveryStep {
  return {
    label: 'Retry scheduled',
    detail: `Attempt ${entry.attempt + 1} at ${formatDate(entry.nextAttemptAt, 'HH:mm:ss', 'en-US')}`,
    state: 'skipped',
  };
}

export function toSteps(entry: DeliveryLogEntry, payload: DeliveryPayload): DeliveryStep[] {
  const event = WEBHOOK_EVENTS.find(({ type }) => type === entry.eventType);
  const signature = signatureStep(payload.responseBody);
  return [
    { label: event?.label ?? 'Event created', detail: entry.eventType, state: 'done' },
    { label: 'Signed', detail: 'HMAC-SHA256', state: 'done' },
    { label: 'Sent', detail: `to ${entry.webhookName}`, state: 'done' },
    responseStep(entry, payload.durationMs),
    ...(signature ? [signature] : []),
    ...(entry.kind === 'retrying' ? [retryStep(entry)] : []),
  ];
}

@Component({
  selector: 'app-delivery-steps',
  styleUrl: './delivery-steps.scss',
  templateUrl: './delivery-steps.html',
})
export class DeliverySteps {
  readonly entry = input.required<DeliveryLogEntry>();
  readonly payload = input.required<DeliveryPayload>();

  protected readonly steps = computed(() => toSteps(this.entry(), this.payload()));
  protected readonly icons: Record<StepState, string> = { done: '✓', failed: '✕', skipped: '–' };
}
