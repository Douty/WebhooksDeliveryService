import { DeliveryPayload } from '../../models/delivery';
import { DeliveryLogEntry } from '../../services/delivery-feed';
import { toSteps } from './delivery-steps';

const entry: DeliveryLogEntry = {
  sequence: 1,
  deliveryId: 'a1',
  webhookName: 'Orders',
  eventType: 'order.created',
  kind: 'delivered',
  at: new Date('2026-12-16T12:00:00Z'),
  attempt: 1,
  nextAttemptAt: new Date('2026-12-16T12:00:05Z'),
  statusCode: 200,
  error: null,
};

const payload: DeliveryPayload = {
  requestHeaders: null,
  requestBody: '{}',
  responseBody: '{"accepted":true,"signature":"Verified"}',
  durationMs: 84,
};

describe('toSteps', () => {
  it('follows a delivery from the event to the signature check', () => {
    const steps = toSteps(entry, payload);

    expect(steps.map(({ label, detail }) => `${label}: ${detail}`)).toEqual([
      'Order submitted: order.created',
      'Signed: HMAC-SHA256',
      'Sent: to Orders',
      'Response received: HTTP 200 in 84 ms',
      'Verified: Signature matches',
    ]);
    expect(steps.every(({ state }) => state === 'done')).toBe(true);
  });

  it('says when the receiver had no secret to check with', () => {
    const steps = toSteps(entry, { ...payload, responseBody: '{"signature":"NoSecret"}' });

    expect(steps.at(-1)).toEqual(
      expect.objectContaining({ label: 'Signature not checked', state: 'skipped' }),
    );
  });

  it('ends with the next attempt while a retry is waiting', () => {
    const steps = toSteps(
      {
        ...entry,
        kind: 'retrying',
        statusCode: 503,
        nextAttemptAt: new Date(2026, 11, 16, 12, 0, 5),
      },
      { ...payload, responseBody: null },
    );

    expect(steps.at(-2)).toEqual(
      expect.objectContaining({ label: 'Response received', state: 'failed' }),
    );
    expect(steps.at(-1)).toEqual({
      label: 'Retry scheduled',
      detail: 'Attempt 2 at 12:00:05',
      state: 'skipped',
    });
  });

  it('ends with the error when nothing came back', () => {
    const steps = toSteps(
      { ...entry, kind: 'failed', statusCode: null, error: 'Connection failed' },
      { ...payload, responseBody: null, durationMs: null },
    );

    expect(steps.at(-1)).toEqual({
      label: 'No response',
      detail: 'Connection failed',
      state: 'failed',
    });
  });

  it('leaves out the check for receivers that do not report one', () => {
    for (const responseBody of ['ok', 'null', '[]', '{"signature":"other"}']) {
      expect(toSteps(entry, { ...payload, responseBody }).at(-1)?.label).toBe('Response received');
    }
  });

  it('never claims a response took 0 ms', () => {
    expect(toSteps(entry, { ...payload, durationMs: 0 })[3].detail).toBe('HTTP 200 in under 1 ms');
  });

  it('leaves out the duration when it was not recorded', () => {
    expect(toSteps(entry, { ...payload, durationMs: null })[3].detail).toBe('HTTP 200');
  });
});
