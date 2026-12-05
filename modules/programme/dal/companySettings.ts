// company_settings_version on D1 (08 §A1.3): the approved versions the loader chooses from. Raw SQL lives in dal/
// (LL-10). Approved rows never change (trg_company_settings_version_rules), so the read needs no version check.
import { prepare, readBatch } from '@pms/platform/db';
import type { Budget } from '@pms/platform/quota';
import type { CompanySettingsRepository } from '../companySettings.ts';
import type { CompanySettingsRow, CompanySettingsState } from '../engine/companySettings.ts';

interface Raw {
  readonly id: string;
  readonly seq: number;
  readonly schema_version: number;
  readonly values_json: string;
  readonly state: CompanySettingsState;
  readonly effective_from_on: string | null;
}

const APPROVED = `SELECT id, seq, schema_version, values_json, state, effective_from_on
  FROM company_settings_version WHERE state = 'approved' ORDER BY seq`;

/** Every approved version, for a read batch of the caller's own. */
export function approvedCompanySettingsRead(db: D1Database): D1PreparedStatement {
  return prepare(db, APPROVED);
}

function rowOf(raw: Raw): CompanySettingsRow {
  return {
    id: raw.id,
    seq: raw.seq,
    schemaVersion: raw.schema_version,
    valuesJson: raw.values_json,
    state: raw.state,
    effectiveFromOn: raw.effective_from_on,
  };
}

/**
 * The loader's repository on D1: one query per `versions()` call, counted against the request's budget. Make one per
 * request, because the budget is the request's; the loader's cache is what lasts across requests.
 */
export function d1CompanySettingsRepository(db: D1Database, budget: Budget): CompanySettingsRepository {
  return {
    async versions() {
      const [result] = await readBatch(db, [approvedCompanySettingsRead(db)], budget);
      return ((result?.results ?? []) as Raw[]).map(rowOf);
    },
  };
}
