import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GlassContainer } from './glass-container';

describe('GlassContainer', () => {
  let component: GlassContainer;
  let fixture: ComponentFixture<GlassContainer>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GlassContainer],
    }).compileComponents();

    fixture = TestBed.createComponent(GlassContainer);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
