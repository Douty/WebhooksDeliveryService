import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Webhook } from '../models/webhook';
import { WebhookReminder } from './webhook-reminder';
import { WebhookStore } from './webhook-store';

describe('WebhookReminder', () => {
  let items: ReturnType<typeof signal<Webhook[]>>;
  let reminder: WebhookReminder;

  beforeEach(() => {
    items = signal<Webhook[]>([]);
    TestBed.configureTestingModule({
      providers: [{ provide: WebhookStore, useValue: { items } }],
    });
    reminder = TestBed.inject(WebhookReminder);
  });

  it('shows when there are no webhooks', () => {
    reminder.remind();

    expect(reminder.visible()).toBe(true);
  });

  it('shows only once', () => {
    reminder.remind();
    reminder.dismiss();
    reminder.remind();

    expect(reminder.visible()).toBe(false);
  });

  it('stays hidden when a webhook exists', () => {
    items.set([{ id: '1' } as Webhook]);

    reminder.remind();

    expect(reminder.visible()).toBe(false);
  });

  it('hides once a webhook is created', () => {
    reminder.remind();
    items.set([{ id: '1' } as Webhook]);

    expect(reminder.visible()).toBe(false);
  });
});
