import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from './api-error-message';

describe('apiErrorMessage', () => {
  const fallback = 'Something went wrong.';

  it('shows the first validation message from a problem response', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'One or more validation errors occurred.',
        errors: { Url: ['Url must be https.'] },
      },
    });

    expect(apiErrorMessage(error, fallback)).toBe('Url must be https.');
  });

  it('explains when the API cannot be reached', () => {
    for (const status of [0, 502, 504]) {
      expect(apiErrorMessage(new HttpErrorResponse({ status }), fallback)).toContain(
        "Couldn't reach the webhooks API",
      );
    }
  });

  it('falls back when the response has no usable message', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 500, error: 'oops' }), fallback)).toBe(
      fallback,
    );
    expect(apiErrorMessage(new Error('boom'), fallback)).toBe(fallback);
  });
});
