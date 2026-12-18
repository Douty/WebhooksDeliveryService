import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { catchError, defer, map, Observable, of, tap, throwError } from 'rxjs';
import { Webhook } from '../models/webhook';
import { HookReceiverApi } from './hook-receiver-api';
import { HookSettings } from './hook-settings';
import { SubscriptionApi, SubscriptionResponse } from './subscription-api';

export const WEBHOOK_PATH = '/hooks';
export const MAX_WEBHOOK_NAME_LENGTH = 40;

export const WEBHOOK_BASE_URL = new InjectionToken<string>('WEBHOOK_BASE_URL', {
  factory: () => inject(HookSettings).baseUrl() ?? location.origin,
});

export interface CreatedWebhook {
  webhook: Webhook;
  secret: string;
}

export function createWebhookUrl(token: string, baseUrl: string): string {
  return new URL(`${WEBHOOK_PATH}/${token}`, baseUrl).href;
}

function toWebhook(
  subscription: SubscriptionResponse,
  name: string,
  receiverToken: string,
): Webhook {
  return {
    id: subscription.id,
    name: name.trim().slice(0, MAX_WEBHOOK_NAME_LENGTH),
    url: subscription.url,
    receiverToken,
    receiverSecret: 'missing',
    eventTypes: subscription.eventTypes,
    createdAt: new Date(subscription.createdAt),
  };
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

@Injectable({ providedIn: 'root' })
export class WebhookStore {
  private readonly api = inject(SubscriptionApi);
  private readonly receiver = inject(HookReceiverApi);
  private readonly baseUrl = inject(WEBHOOK_BASE_URL);
  private readonly webhookList = signal<Webhook[]>([]);

  readonly items = this.webhookList.asReadonly();

  create(name: string, eventTypes: string[]): Observable<CreatedWebhook> {
    return defer(() => {
      const receiverToken = crypto.randomUUID();
      const url = createWebhookUrl(receiverToken, this.baseUrl);
      return this.api.create(url, eventTypes).pipe(
        map(({ subscription, secret }) => ({
          webhook: toWebhook(subscription, name, receiverToken),
          secret,
        })),
      );
    }).pipe(tap(({ webhook }) => this.webhookList.update((webhooks) => [webhook, ...webhooks])));
  }

  rotateSecret(id: string): Observable<string> {
    return this.api
      .rotateSecret(id)
      .pipe(
        tap(() =>
          this.update(id, (webhook) =>
            webhook.receiverSecret === 'saved'
              ? { ...webhook, receiverSecret: 'outdated' }
              : webhook,
          ),
        ),
      );
  }

  saveReceiverSecret(webhook: Webhook, secret: string): Observable<void> {
    return this.receiver
      .setSecret(webhook.receiverToken, secret.trim())
      .pipe(
        tap(() => this.update(webhook.id, (current) => ({ ...current, receiverSecret: 'saved' }))),
      );
  }

  remove(id: string): Observable<void> {
    return this.api.delete(id).pipe(
      catchError((error) => (isNotFound(error) ? of(undefined) : throwError(() => error))),
      tap(() =>
        this.webhookList.update((webhooks) => webhooks.filter((webhook) => webhook.id !== id)),
      ),
    );
  }

  private update(id: string, change: (webhook: Webhook) => Webhook): void {
    this.webhookList.update((webhooks) =>
      webhooks.map((webhook) => (webhook.id === id ? change(webhook) : webhook)),
    );
  }
}
