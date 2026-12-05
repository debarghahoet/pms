// Company settings versions, pure rules (08 §A1.3; 13 §2.1, §2.2). No I/O and no clock: the date is an argument.
import { type CompanySettings, validateCompanySettings } from '@pms/contracts/config';
import type { COMPANY_SETTINGS_STATE } from '@pms/contracts/enums';
import { type IsoDate, isIsoDate } from '@pms/platform/time';

/** The `company_settings_version` states (08 §A1.3; LL-07). Only `approved` rows are ever in force or pinned. */
export type CompanySettingsState = (typeof COMPANY_SETTINGS_STATE)[number];

/** One `company_settings_version` row as stored, before any check. */
export interface CompanySettingsRow {
  readonly id: string;
  readonly seq: number;
  readonly schemaVersion: number;
  readonly valuesJson: string;
  readonly state: CompanySettingsState;
  readonly effectiveFromOn: string | null;
}

/** An approved version, read and checked. `settings` is deep-frozen, because loaders share it between requests. */
export interface CompanySettingsVersion {
  readonly id: string;
  readonly seq: number;
  readonly effectiveFromOn: IsoDate;
  readonly settings: CompanySettings;
}

/** The `CompanySettings` schema versions this build reads (08 §A1.3 `schema_version`). */
export const COMPANY_SETTINGS_SCHEMA_VERSIONS: readonly number[] = [1];

/**
 * The version in force on a date (08 §A1.3): the approved row with the latest `effective_from_on` on or before it,
 * then the highest `seq`. Several approved rows can coexist, because a calendar change starts at a future year
 * boundary (13 §2.4). Rows that aren't approved never count, whatever their dates.
 */
export function versionInForce(rows: readonly CompanySettingsRow[], on: IsoDate): CompanySettingsRow | undefined {
  let best: CompanySettingsRow | undefined;
  for (const row of rows) {
    const from = row.effectiveFromOn;
    if (row.state !== 'approved' || from === null || from > on) continue;
    if (best === undefined || from > (best.effectiveFromOn ?? '') || (from === best.effectiveFromOn && row.seq > best.seq)) best = row;
  }
  return best;
}

/** Why a stored row can't be used. Each is a data fault, never a user error. */
export type CompanySettingsFault =
  | 'company_settings_not_approved'
  | 'company_settings_effective_date'
  | 'company_settings_schema_version'
  | 'company_settings_json'
  | 'company_settings_invalid'
  | 'company_settings_incomplete';

export type ReadResult = { readonly version: CompanySettingsVersion } | { readonly fault: CompanySettingsFault };

/**
 * Reads one approved row into a version. The stored document must be whole: `CompanySettings` fills defaults, so a
 * document missing a value would otherwise take whatever today's code default is, and an approved, pinned version
 * would change under its cycles (13 §2.1: approved versions are immutable). So the parsed value must equal the
 * stored JSON exactly, and the layer-3 cross-checks (08 §4.10, 13 §5.2 rule 4) must pass. The schema accepts only
 * `schemaVersion: 1`, so a row and its document agree once both checks pass.
 */
export function readCompanySettingsRow(row: CompanySettingsRow): ReadResult {
  if (row.state !== 'approved') return { fault: 'company_settings_not_approved' };
  const from = row.effectiveFromOn;
  if (from === null || !isIsoDate(from)) return { fault: 'company_settings_effective_date' };
  if (!COMPANY_SETTINGS_SCHEMA_VERSIONS.includes(row.schemaVersion)) return { fault: 'company_settings_schema_version' };
  let json: unknown;
  try {
    json = JSON.parse(row.valuesJson);
  } catch {
    return { fault: 'company_settings_json' };
  }
  const checked = validateCompanySettings(json);
  if (checked.value === undefined) return { fault: 'company_settings_invalid' };
  if (!sameJson(checked.value, json)) return { fault: 'company_settings_incomplete' };
  return { version: { id: row.id, seq: row.seq, effectiveFromOn: from, settings: deepFreeze(checked.value) } };
}

/** Structural equality of two JSON values; key order doesn't matter. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  return ka.every((k) => Object.hasOwn(rb, k) && sameJson(ra[k], rb[k]));
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) for (const v of Object.values(value)) deepFreeze(v);
  return Object.freeze(value);
}
