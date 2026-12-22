// The minimal staging seed (`db/tools/seed.mjs --admins-only`): the company, its settings and the five People Operations and Leadership
// personas with their roles, so that someone can sign in and import the real Tech, Product and Marketing people from Keka. It writes no
// synthetic Tech, Product or Marketing person, none of their departments and no pilot layer. A writer of its own, not a filter of org.ts:
// that one names people who are not here (the grants' approver, the settings' editor, the go-live load).
// The five keep the full seed's ids and employee numbers, so their personas resolve unchanged. Nothing here has an HR system id: the Keka
// import must not read these departments or people as linked. Synthetic only (the guard in seed.mjs's plain file).
import { bootstrapCompanySettingsRow } from '@pms/programme';
import { seedId } from './ids.ts';
import { BOOTSTRAP_ON, GO_LIVE_ON } from './org.ts';
import { COMPANY_NAME, DEPARTMENTS, type DeptKey, emailOf, joinedOn, person } from './roster.ts';
import { ist, parseIsoDate } from './time.ts';
import { sealedRow, SeedWriter, type Op } from './writer.ts';

/** In the order their managers exist: the Leadership member, the HR Sponsor, then the Sponsor's reports. */
export const ADMIN_PERSON_KEYS = ['leadership.member.a', 'people.hr.sponsor', 'people.hr.admin.a', 'people.hr.admin.b', 'people.hrbp'] as const;
const DEPT_KEYS: readonly DeptKey[] = ['people', 'leadership'];

export function writeAdmins(): SeedWriter {
  const w = new SeedWriter();
  const boot = parseIsoDate(BOOTSTRAP_ON);
  const live = parseIsoDate(GO_LIVE_ON);
  const made = ist(live, 11, 0);
  const std = { created_at: made, updated_at: made };
  const pid = (key: string) => seedId('person', key);
  const deptId = (key: DeptKey) => seedId('org_unit', 'department', key);
  const admin = 'people.hr.admin.a';
  const sponsor = 'people.hr.sponsor';

  const companyId = seedId('org_unit', 'company');
  w.insert('org_unit', { id: companyId, kind: 'company', name: COMPANY_NAME, parent_id: null, hr_system_id: null, source: 'app', ...std });
  for (const d of DEPARTMENTS.filter((x) => DEPT_KEYS.includes(x.key))) {
    w.insert('org_unit', { id: deptId(d.key), kind: 'department', name: d.name, parent_id: companyId, hr_system_id: null, source: 'app', ...std });
  }

  for (const key of ADMIN_PERSON_KEYS) {
    const s = person(key);
    const id = pid(key);
    const joined = joinedOn(s);
    w.insert('person', {
      id,
      hr_system_id: null,
      employee_number: s.number,
      work_email: emailOf(key),
      display_name: s.name,
      designation: s.designation,
      designation_key: s.designation.trim().toLowerCase(),
      department_id: deptId(s.dept),
      employment_type: s.type,
      joined_on: joined,
      exited_on: null,
      on_notice_since: null,
      status: 'active',
      source_hash: null,
      created_via: s.bootstrap ? 'bootstrap' : 'hr',
      ...std,
    });
    w.insert('identity_link', { person_id: id, google_sub: `seed-sub-${key}`, bound_email: emailOf(key), state: 'active', bound_at: made, ...std });
    w.insert('person_ref', { ref: seedId('person_ref', key), person_id: id, created_at: made });

  }

  // everyone first: a team change names who asked for it, who may come later in the list
  for (const key of ADMIN_PERSON_KEYS) {
    const s = person(key);
    const id = pid(key);
    const joined = joinedOn(s);

    // the joiner as a team change, as provisionPerson writes one: what the period, the department and the line name as their source
    const manager = s.manager;
    const by = key === admin ? sponsor : admin;
    const change = seedId('team_change', 'joiner', key, GO_LIVE_ON);
    w.insert('team_change', {
      id: change,
      kind: 'joiner',
      subject_person_id: id,
      requested_by_person_id: pid(by),
      requested_by_role: 'hr_admin',
      to_manager_person_id: manager ? pid(manager) : null,
      to_department_id: deptId(s.dept),
      effective_on: GO_LIVE_ON,
      details_json: '{}',
      state: 'applied',
      applied_at: made,
      ...std,
    });
    w.insert('employment_period', { id: seedId('employment_period', key, joined), person_id: id, joined_on: joined, exited_on: null, hr_system_id: null, team_change_id: change, created_at: made });
    w.insert('person_org_unit', { id: seedId('person_org_unit', key, 'department', GO_LIVE_ON), person_id: id, org_unit_id: deptId(s.dept), kind: 'department', valid_from: GO_LIVE_ON, valid_to: null, source: 'hr', team_change_id: change, set_by_person_id: pid(by), created_at: made });
    if (manager) {
      w.insert('reporting_line', { id: seedId('reporting_line', key, GO_LIVE_ON), person_id: id, manager_person_id: pid(manager), kind: 'primary', valid_from: GO_LIVE_ON, valid_to: null, voided_at: null, source: 'hr_correction', team_change_id: change, created_at: made });
    }
    w.insert('org_ancestor', { ancestor_id: id, descendant_id: id, depth: 0 });
    for (let m = manager, depth = 1; m !== undefined; m = person(m).manager, depth++) w.insert('org_ancestor', { ancestor_id: pid(m), descendant_id: id, depth });
  }

  // One bootstrap grant (HR Admin A, AZ-04); the others are approved, each by someone who is neither the asker nor the subject
  const grant = (key: string, role: string, scopeKind: 'global' | 'departments', scope: readonly string[], approver?: string) => {
    const id = seedId('role_grant', role, key, scope.join(','));
    let approvalId: string | null = null;
    if (approver !== undefined) {
      approvalId = seedId('approval', 'role_grant', id);
      w.insert('approval', {
        id: approvalId,
        kind: 'role_grant',
        target_id: id,
        subject_person_id: pid(key),
        requested_by_person_id: pid(admin),
        approver_roles_json: '["hr_sponsor","hr_admin"]',
        approvals_needed: 1,
        first_approver_person_id: pid(approver),
        first_approved_at: ist(live, 15, 0),
        first_approver_slot: approver === sponsor ? 'hr_sponsor' : 'hr_admin',
        state: 'approved',
        expires_at: ist(live + 14, 10, 0),
        created_at: ist(live, 10, 0),
        updated_at: ist(live, 15, 0),
      });
    }
    w.insert('role_grant', {
      id,
      person_id: pid(key),
      role,
      scope_kind: scopeKind,
      scope_json: JSON.stringify(scope),
      state: 'active',
      valid_from: GO_LIVE_ON,
      valid_to: null,
      requested_by_person_id: pid(admin),
      approval_id: approvalId,
      suspended_reason_code: null,
      bootstrap: approver === undefined ? 1 : 0,
      ...std,
    });
  };
  grant(admin, 'hr_admin', 'global', []);
  grant('people.hr.admin.b', 'hr_admin', 'global', [], sponsor);
  grant(sponsor, 'hr_sponsor', 'global', [], 'people.hr.admin.b');
  grant('people.hrbp', 'hrbp', 'departments', [deptId('people')], sponsor);
  grant('leadership.member.a', 'leadership_viewer', 'global', [], sponsor);

  const v1 = bootstrapCompanySettingsRow(seedId('company_settings_version', 1));
  const bootAt = ist(boot, 10, 0);
  w.insert('company_settings_version', {
    id: v1.id,
    seq: v1.seq,
    schema_version: v1.schemaVersion,
    values_json: v1.valuesJson,
    changed_json: '[]',
    base_version_id: null,
    state: v1.state,
    effective_from_on: v1.effectiveFromOn,
    reason: "Go-live values: D5's calendar and D6's eligibility (13 §5.4)",
    edited_by_person_id: pid(admin),
    needs_hr_sponsor: 0,
    approval_id: null,
    bootstrap: 1,
    approved_at: bootAt,
    created_at: bootAt,
    updated_at: bootAt,
  });
  w.insert('access_mode', { id: 1, mode: 'normal', reason_code: null, set_by_person_id: null, created_at: bootAt, updated_at: bootAt });
  w.insert('maintenance_mode', { id: 1, writes_frozen: 0, notice_from: null, notice_to: null, notice_code: null, set_by_person_id: null, created_at: bootAt, updated_at: bootAt });
  w.insert('feature_flag', { key: 'd34_counts_per_level', enabled: 1, scope_json: '{}', decision_ref: 'D34', set_by_person_id: pid(admin), created_at: bootAt, updated_at: bootAt });
  return w;
}

/**
 * Stands for "something sealed on `on`", so the sealer lays down that year's data key. These rows seal nothing themselves, but the
 * demo KPIs added later (tools/pilot-demo-kpis.mjs) are sealed with the key derived from the KEK, and the Worker would otherwise make a
 * random one the first time somebody writes, after which that file is refused (seed_data_key_differs).
 */
export const dataKeyMarker = (on: string): Op => ({ op: 'insert', tier: 'content', table: 'pilot_kpi', row: { description_ct: sealedRow('pilot_kpi', 'description_ct', 'data-key', 1, '', on) } });
