import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Webhook } from '../models/webhook';
import { WebhookReminder } from './webhook-reminder';
import { WebhookStore } from './webhook-store';

describe('WebhookReminder', () => {
  let items: ReturnType<typeof signal<Webhook[]>>;
  let reminder: WebhookReminder;
  let action: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    items = signal<Webhook[]>([]);
    action = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [{ provide: WebhookStore, useValue: { items } }],
    });
    reminder = TestBed.inject(WebhookReminder);
  });

  it('shows when there are no webhooks', () => {
    reminder.remindBefore(action);

    expect(reminder.visible()).toBe(true);
  });

  it('shows only once', () => {
    reminder.remindBefore(action);
    reminder.dismiss();
    reminder.remindBefore(action);

    expect(reminder.visible()).toBe(false);
  });

  it('stays hidden when a webhook exists', () => {
    items.set([{ id: '1' } as Webhook]);

    reminder.remindBefore(action);

    expect(reminder.visible()).toBe(false);
  });

  it('hides once a webhook is created', () => {
    reminder.remindBefore(action);
    items.set([{ id: '1' } as Webhook]);

    expect(reminder.visible()).toBe(false);
  });

  it('holds the action until the reminder is dismissed, then runs it once', () => {
    reminder.remindBefore(action);
    expect(action).not.toHaveBeenCalled();

    reminder.dismiss();
    reminder.dismiss();

    expect(action).toHaveBeenCalledOnce();
  });

  it('runs the action straight away once the reminder has been shown', () => {
    reminder.remindBefore(() => {});
    reminder.dismiss();

    reminder.remindBefore(action);

    expect(action).toHaveBeenCalledOnce();
  });

  it('runs the action straight away when a webhook exists', () => {
    items.set([{ id: '1' } as Webhook]);

    reminder.remindBefore(action);

    expect(action).toHaveBeenCalledOnce();
  });
});
