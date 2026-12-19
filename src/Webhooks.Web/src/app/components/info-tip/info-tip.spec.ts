import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InfoTip } from './info-tip';

describe('InfoTip', () => {
  let fixture: ComponentFixture<InfoTip>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InfoTip],
    }).compileComponents();

    fixture = TestBed.createComponent(InfoTip);
    fixture.componentRef.setInput('text', 'Explains the section.');
    await fixture.whenStable();
  });

  it('links the trigger to its tooltip text', () => {
    const element: HTMLElement = fixture.nativeElement;
    const trigger = element.querySelector('button')!;
    const tooltip = element.querySelector('[role="tooltip"]')!;

    expect(trigger.getAttribute('aria-describedby')).toBe(tooltip.id);
    expect(tooltip.textContent).toBe('Explains the section.');
  });
});
