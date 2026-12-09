// What a write's rejection says (D97: server-only outcomes in a dialog): the window closed, a date the API puts outside it
// (only it knows the opening), or a refusal the client's checks didn't predict.
import type { ApiError } from '../../apiClient.ts';

export type Refusal = 'windowClosed' | 'dateOutside' | 'refused';

export function refusalOf(error: ApiError): Refusal {
  if (error.code === 'WINDOW_CLOSED') return 'windowClosed';
  const fields = (error.details as { fields?: unknown } | null)?.fields;
  if (error.code === 'VALIDATION_FAILED' && Array.isArray(fields) && fields.includes('recordOn')) return 'dateOutside';
  return 'refused';
}
