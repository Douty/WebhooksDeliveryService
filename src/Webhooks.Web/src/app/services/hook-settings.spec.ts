import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HOOKS_API_URL } from './hook-receiver-api';
import { HookSettings } from './hook-settings';
import { WEBHOOK_BASE_URL } from './webhook-store';

describe('HookSettings', () => {
  let settings: HookSettings;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    settings = TestBed.inject(HookSettings);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the base URL the API is configured with', () => {
    settings.load().subscribe();
    http.expectOne(`${HOOKS_API_URL}/settings`).flush({ baseUrl: 'http://localhost:8080' });

    expect(TestBed.inject(WEBHOOK_BASE_URL)).toBe('http://localhost:8080');
  });

  it('falls back to the page origin when the API has no base URL', () => {
    settings.load().subscribe();
    http.expectOne(`${HOOKS_API_URL}/settings`).flush({ baseUrl: null });

    expect(TestBed.inject(WEBHOOK_BASE_URL)).toBe(location.origin);
  });

  it('falls back to the page origin when the settings cannot be loaded', () => {
    let completed = false;
    settings.load().subscribe({ complete: () => (completed = true) });
    http
      .expectOne(`${HOOKS_API_URL}/settings`)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(completed).toBe(true);
    expect(TestBed.inject(WEBHOOK_BASE_URL)).toBe(location.origin);
  });
});
