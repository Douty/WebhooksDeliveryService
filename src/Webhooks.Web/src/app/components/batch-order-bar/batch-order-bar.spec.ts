import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BatchOrderBar } from './batch-order-bar';

describe('BatchOrderBar', () => {
  let component: BatchOrderBar;
  let fixture: ComponentFixture<BatchOrderBar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BatchOrderBar],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(BatchOrderBar);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
