// AZ-103: no content in audit events. `details_json` takes allow-listed keys only (field names changed,
// setting diffs, reason codes, counts), at every depth. Like the action list, each build item that
// writes a key adds it here with the section that names it (08 §A4.3).
import { AppError } from '@pms/platform/errors';

export const DETAIL_KEYS = [
  'participants', // §5.1 B-01: the frozen roster's size
  'rows', // §10.2 import.commit and §11.4 export.create: counts only
  'units', // §10.2 import.commit: person-weeks
  'csvSha256', // §11.4 export.create
  'rules', // §5.7 rating.submit: rule results, never the rating
  'guardrail', // §5.7 rating.submit: the guardrail state
  'nominationId', // §5.11 feedback.respond: the nomination only, never the response (AZ-99)
  'fields', // AZ-103: names of the fields changed
  'changes', // AZ-103 setting diffs; §A1.3: each Company settings change with old and new values
  'cfg', // §A1.3, 13 §5.2: the CFG id a change touches
  'old',
  'new',
  'template', // AZ-102: a notification's template only
  'effectiveOn', // §A1.2: team changes carry codes, dates and field names only
  'releaseOn', // §5.8: a cycle's release date
  'persona', // §A4.1a auth.persona_sign_in: the persona's key, never a person
  'mode', // §A4.1a auth.persona_sign_in: 'login' or 'step_up'
] as const;

export type DetailKey = (typeof DETAIL_KEYS)[number];
export type DetailValue = string | number | boolean | null | readonly DetailValue[] | { readonly [key: string]: DetailValue };
export type AuditDetails = { readonly [K in DetailKey]?: DetailValue };

/** Limits that keep details to codes and counts: a string longer than this is prose, not a code. */
export const MAX_DETAIL_STRING = 200;
export const MAX_DETAIL_ARRAY = 100;
export const MAX_DETAIL_DEPTH = 4;
export const MAX_DETAILS_BYTES = 4096;

const ALLOWED: ReadonlySet<string> = new Set(DETAIL_KEYS);

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

function check(value: unknown, depth: number): void {
  if (depth > MAX_DETAIL_DEPTH) throw bug('audit_details_depth');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw bug('audit_details_value');
    return;
  }
  if (typeof value === 'string') {
    if (value.length > MAX_DETAIL_STRING) throw bug('audit_details_string');
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_DETAIL_ARRAY) throw bug('audit_details_array');
    for (const item of value) check(item, depth + 1);
    return;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [key, item] of Object.entries(value)) {
      if (!ALLOWED.has(key)) throw bug('audit_details_key');
      check(item, depth + 1);
    }
    return;
  }
  throw bug('audit_details_value'); // undefined, bigint, functions, dates, class instances
}

/** The `details_json` text for allow-listed details; `{}` when there are none (AZ-103). */
export function detailsJson(details: AuditDetails | undefined): string {
  if (details === undefined) return '{}';
  if (details === null || typeof details !== 'object' || Array.isArray(details)) throw bug('audit_details_value');
  check(details, 0);
  const json = JSON.stringify(details);
  if (new TextEncoder().encode(json).length > MAX_DETAILS_BYTES) throw bug('audit_details_size');
  return json;
}
