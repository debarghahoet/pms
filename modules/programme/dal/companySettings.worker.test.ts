// The loader on local D1 with the real schema (08 §A1.3): only approved rows reach it, whatever their dates, and it
// picks the version in force and serves pins from them. Rows are inserted once: approved ones can't be changed or
// deleted (trg_company_settings_version_rules, _no_delete), and storage is isolated per test file.
import { env } from 'cloudflare:test';
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { isAppError } from '@pms/platform/errors';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoDate } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../../../db/test-migrations.ts';
import { BOOTSTRAP_COMPANY_SETTINGS_ID, bootstrapCompanySettingsRow, createCompanySettingsLoader } from '../companySettings.ts';
import { approvedCompanySettingsRead, d1CompanySettingsRepository } from './companySettings.ts';

const db = env.DB;
const AT = '2026-03-20T04:30:00.000Z';
const on = (s: string) => s as IsoDate;

const EDITOR = '7c0e1f2a-3b4c-4d5e-8f60-718293a4b5c6';
const APPROVER = '8d1f2a3b-4c5d-4e6f-9071-8293a4b5c6d7';
const APPROVAL = '9e2a3b4c-5d6e-4f70-8182-93a4b5c6d7e8';
const FY2027 = 'a03b4c5d-6e7f-4081-9293-a4b5c6d7e8f9';
const REJECTED = 'b14c5d6e-7f80-4192-a3a4-b5c6d7e8f9a0';
const WITHDRAWN = 'c25d6e7f-8091-42a3-b4b5-c6d7e8f9a0b1';
const DRAFT = 'd36e7f80-91a2-43b4-85c6-d7e8f9a0b1c2';

const values = JSON.stringify(COMPANY_SETTINGS_SEED);

function person(id: string, label: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at)
       VALUES (?, ?, ?, 'employee', 'active', 'load', ?, ?)`,
    )
    .bind(id, `${id}@`, label, AT, AT); // the CHECK needs an '@' after the first character; no address
}

function version(id: string, seq: number, state: string, effectiveFromOn: string | null, extra: { approvalId?: string; bootstrap?: 1 } = {}) {
  return db
    .prepare(
      `INSERT INTO company_settings_version (id, seq, schema_version, values_json, state, effective_from_on, reason,
         edited_by_person_id, approval_id, bootstrap, created_at, updated_at)
       VALUES (?, ?, 1, ?, ?, ?, 'Synthetic', ?, ?, ?, ?, ?)`,
    )
    .bind(id, seq, values, state, effectiveFromOn, EDITOR, extra.approvalId ?? null, extra.bootstrap ?? 0, AT, AT);
}

/** The log-only reason of the INTERNAL error a call throws. */
async function reasonOf(call: Promise<unknown>): Promise<string | undefined> {
  try {
    await call;
  } catch (e) {
    if (isAppError(e) && e.code === 'INTERNAL') return e.reason;
  }
  return undefined;
}

beforeAll(async () => {
  await applyMigrations(db);
  const bootstrap = bootstrapCompanySettingsRow();
  await db.batch([
    person(EDITOR, 'HR Admin A'),
    person(APPROVER, 'HR Admin B'),
    db
      .prepare(
        `INSERT INTO approval (id, kind, target_id, requested_by_person_id, approver_roles_json, approvals_needed,
           first_approver_person_id, first_approved_at, state, expires_at, created_at, updated_at)
         VALUES (?, 'company_settings', ?, ?, '["hr_admin"]', 1, ?, ?, 'approved', ?, ?, ?)`,
      )
      .bind(APPROVAL, FY2027, EDITOR, APPROVER, AT, '2026-03-27T04:30:00.000Z', AT, AT),
    version(bootstrap.id, bootstrap.seq, 'approved', bootstrap.effectiveFromOn, { bootstrap: 1 }),
    version(FY2027, 2, 'approved', '2027-04-01', { approvalId: APPROVAL }),
    // Never in force, even where their dates would win.
    version(REJECTED, 3, 'rejected', '2027-01-01'),
    version(WITHDRAWN, 4, 'withdrawn', '2027-02-01'),
    version(DRAFT, 5, 'draft', '2027-03-01'),
  ]);
});

describe('company_settings_version on D1', () => {
  it('reads approved rows only, as the loader expects them', async () => {
    expect(await db.prepare('SELECT count(*) AS n FROM company_settings_version').first('n')).toBe(5);
    const { results } = await approvedCompanySettingsRead(db).all();
    expect(results.map((r) => r['id'])).toEqual([BOOTSTRAP_COMPANY_SETTINGS_ID, FY2027]);
    const [first] = await d1CompanySettingsRepository(db, new Budget(REQUEST_LIMITS)).versions();
    expect(first).toEqual(bootstrapCompanySettingsRow());
  });

  it('spends one query of the request budget per read', async () => {
    const budget = new Budget(REQUEST_LIMITS);
    await d1CompanySettingsRepository(db, budget).versions();
    expect(budget.left().queries).toBe(REQUEST_LIMITS.queries - 1);
  });

  it('gives the version in force on each date, and none before the first', async () => {
    const loader = createCompanySettingsLoader(d1CompanySettingsRepository(db, new Budget(REQUEST_LIMITS)));
    expect((await loader.inForceOn(on('2026-12-05'))).id).toBe(BOOTSTRAP_COMPANY_SETTINGS_ID);
    expect((await loader.inForceOn(on('2027-03-31'))).id).toBe(BOOTSTRAP_COMPANY_SETTINGS_ID);
    expect((await loader.inForceOn(on('2027-04-01'))).id).toBe(FY2027);
    expect(await reasonOf(loader.inForceOn(on('2026-03-31')))).toBe('company_settings_none_in_force');
  });

  it('serves pins of approved versions only', async () => {
    const loader = createCompanySettingsLoader(d1CompanySettingsRepository(db, new Budget(REQUEST_LIMITS)));
    expect((await loader.pinned(FY2027)).seq).toBe(2);
    for (const id of [REJECTED, WITHDRAWN, DRAFT]) expect(await reasonOf(loader.pinned(id)), id).toBe('company_settings_pin_unknown');
  });
});
