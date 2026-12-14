import { Component } from '@angular/core';
import { GlassContainer } from '../glass-container/glass-container';

@Component({
  imports: [GlassContainer],
  selector: 'app-webhook-editor',
  styleUrl: './webhook-editor.scss',
  templateUrl: './webhook-editor.html',
})
export class WebhookEditor {}
