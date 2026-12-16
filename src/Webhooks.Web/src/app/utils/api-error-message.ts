import { HttpErrorResponse } from '@angular/common/http';

const UNREACHABLE_STATUSES = new Set([0, 502, 503, 504]);

interface ProblemDetails {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (UNREACHABLE_STATUSES.has(error.status)) {
    return "Couldn't reach the webhooks API. Is it running?";
  }

  const problem: ProblemDetails | null = typeof error.error === 'object' ? error.error : null;
  const [firstValidationMessage] = Object.values(problem?.errors ?? {}).flat();
  return firstValidationMessage ?? problem?.detail ?? fallback;
}
