// The read-only Company settings loader (WI-LL-51, first step; 08 §A5, §A4.4; D5, D64, T-041). The cycle engine
// reads the calendar and the eligibility defaults through it: the version in force on a date when a cycle is
// scheduled or opened, then only the version the cycle pinned (13 §2.2).
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';
import type { IsoDate } from '@pms/platform/time';
import {
  type CompanySettingsFault,
  type CompanySettingsRow,
  type CompanySettingsVersion,
  readCompanySettingsRow,
  versionInForce,
} from './engine/companySettings.ts';

/**
 * Where the rows come from. The D1 implementation (after WI-LL-05) runs one statement:
 * `SELECT id, seq, schema_version, values_json, state, effective_from_on FROM company_settings_version
 *  WHERE state = 'approved'`. It picks nothing itself: the rule for the version in force is `versionInForce`, so it
 * lives in one place. A handful of rows exist each year, so reading them all is cheap.
 */
export interface CompanySettingsRepository {
  versions(): Promise<readonly CompanySettingsRow[]>;
}

/** Checked versions by id. Approved versions never change, so an entry never goes stale. */
export type CompanySettingsCache = Map<string, CompanySettingsVersion>;

export interface CompanySettingsLoader {
  /** The version in force on a business date: B-02 when a cycle is scheduled, B-01 at open (08 §A1.3). */
  inForceOn(on: IsoDate): Promise<CompanySettingsVersion>;
  /** The version a cycle pinned (`cycle.company_settings_version_id`). Served from the cache after the first read. */
  pinned(id: string): Promise<CompanySettingsVersion>;
}

/**
 * Caches by version id only, never by date: an approval can change what is in force on a date, but never an
 * approved version. To share the cache across requests, keep one `CompanySettingsCache` at module scope and pass it
 * in; each call makes its own otherwise. Every failure is a data fault, so it surfaces as `INTERNAL` with the fault
 * as the log-only reason (08 §15.3).
 */
export function createCompanySettingsLoader(
  repository: CompanySettingsRepository,
  cache: CompanySettingsCache = new Map(),
): CompanySettingsLoader {
  const read = (row: CompanySettingsRow): CompanySettingsVersion => {
    const hit = cache.get(row.id);
    if (hit !== undefined) return hit;
    const result = readCompanySettingsRow(row);
    if ('fault' in result) throw fault(result.fault);
    cache.set(row.id, result.version);
    return result.version;
  };
  return {
    async inForceOn(on) {
      const row = versionInForce(await repository.versions(), on);
      if (row === undefined) throw fault('company_settings_none_in_force');
      return read(row);
    },
    async pinned(id) {
      const hit = cache.get(id);
      if (hit !== undefined) return hit;
      const row = (await repository.versions()).find((r) => r.id === id && r.state === 'approved');
      if (row === undefined) throw fault('company_settings_pin_unknown');
      return read(row);
    },
  };
}

function fault(reason: CompanySettingsFault | 'company_settings_none_in_force' | 'company_settings_pin_unknown'): AppError {
  return new AppError('INTERNAL', { reason });
}

// ---------------------------------------------------------------------------------------------------------------
// Version 1 and an in-memory repository, for tests and for the cycle engine until WI-LL-05's table lands
// ---------------------------------------------------------------------------------------------------------------

/** A fixed id for the in-memory version 1. The deployed row gets its own id. */
export const BOOTSTRAP_COMPANY_SETTINGS_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Version 1's first day *(proposal)*: 1 April 2026, the start of FY2026, the first performance year with cycles
 * (the March 2027 transition annual, 08 §5.13). The version in force on a period's start cuts that period
 * (08 §A4.4), so version 1 must already be in force on the first day of any period the engine cuts.
 */
export const BOOTSTRAP_COMPANY_SETTINGS_EFFECTIVE_FROM = '2026-04-01';

/**
 * Version 1 as the deploy seeds it (08 §A1.3, §A2): `seq = 1`, `bootstrap = 1`, approved without a second approver,
 * with D5's and D6's values. `values_json` is the whole seed, never `{}`, so later default changes can't alter it.
 */
export function bootstrapCompanySettingsRow(id: string = BOOTSTRAP_COMPANY_SETTINGS_ID): CompanySettingsRow {
  return {
    id,
    seq: 1,
    schemaVersion: COMPANY_SETTINGS_SEED.schemaVersion,
    valuesJson: JSON.stringify(COMPANY_SETTINGS_SEED),
    state: 'approved',
    effectiveFromOn: BOOTSTRAP_COMPANY_SETTINGS_EFFECTIVE_FROM,
  };
}

/** A repository over fixed rows: by default, version 1 alone. */
export function memoryCompanySettingsRepository(
  rows: readonly CompanySettingsRow[] = [bootstrapCompanySettingsRow()],
): CompanySettingsRepository {
  const copy = [...rows];
  return { versions: () => Promise.resolve(copy) };
}
