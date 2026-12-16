export interface WebhookEventOption {
  type: string;
  label: string;
}

export type ReceiverSecretState = 'missing' | 'saved' | 'outdated';

export interface Webhook {
  id: string;
  name: string;
  url: string;
  receiverToken: string;
  receiverSecret: ReceiverSecretState;
  eventTypes: string[];
  createdAt: Date;
}
