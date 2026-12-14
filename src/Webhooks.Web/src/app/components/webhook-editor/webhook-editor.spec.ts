import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WebhookEditor } from './webhook-editor';

describe('WebhookEditor', () => {
  let fixture: ComponentFixture<WebhookEditor>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WebhookEditor],
    }).compileComponents();

    fixture = TestBed.createComponent(WebhookEditor);
    await fixture.whenStable();
  });

  it('shows a titled webhooks section', () => {
    const section: HTMLElement = fixture.nativeElement.querySelector('section');
    expect(section.getAttribute('aria-labelledby')).toBe('webhook-editor-title');
    expect(fixture.nativeElement.querySelector('h2').textContent).toContain('Webhooks');
  });
});
