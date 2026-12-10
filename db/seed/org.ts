// People and teams (08 §3.4, §A1.2, §A3; D10, D50): the bootstrap rows, the go-live load, the lines it wrote, and
// what managers and HR changed since, which is §A2's "Team changes" row. Also the grants every persona needs, the
// Company settings version 1 and the two singletons nothing else inserts (WI-LL-07).
import { bootstrapCompanySettingsRow } from '@pms/programme';
import { seedId } from './ids.ts';
import {
  COMPANY_NAME,
  DEPARTMENTS,
  type DeptKey,
  emailOf,
  JOINER_KEY,
  joinedOn,
  type PersonSpec,
  person,
  type PodKey,
  PODS,
  type ProgrammeKey,
  REHIRE_KEY,
  ROSTER,
  SEED_INVITED,
} from './roster.ts';
import { type DayNumber, ist, isoDate, parseIsoDate } from './time.ts';
import type { SeedWriter } from './writer.ts';

/** The fixed history every as-of date shares. */
export const BOOTSTRAP_ON = '2026-06-01'; // §13.4 and §A6 question 1 (a): three people and two grants before any load
export const GO_LIVE_ON = '2026-06-05'; // the first people load, held, approved and applied (§A3 steps 4–6)
const REHIRE_EXIT_ON = '2026-07-31';
const REHIRE_REJOIN_ON = '2026-09-01';
/** The as-of range: after the rehire's return, and inside FY2026, so every sealed value uses dk2026 (§12.2). */
export const EARLIEST_AS_OF = '2026-10-01';
export const LATEST_AS_OF = '2027-03-15';

export type PersonStatus = 'pre_joining' | 'active' | 'on_notice' | 'exited';
type LineSource = 'load' | 'manager' | 'hr_correction' | 'succession';

export interface Line {
  readonly id: string;
  readonly person: string;
  readonly manager: string;
  readonly from: DayNumber;
  readonly to: DayNumber | null; // exclusive (BR-03)
  readonly source: LineSource;
  readonly teamChange?: string;
  readonly reasonCode?: string;
}

export interface SeedPerson {
  readonly spec: PersonSpec;
  readonly id: string;
  readonly status: PersonStatus;
  readonly joinedOn: string;
  readonly exitedOn: string | null;
  readonly onNoticeSince: string | null;
}

export interface Org {
  readonly asOf: DayNumber;
  readonly companyId: string;
  readonly deptId: Readonly<Record<DeptKey, string>>;
  readonly podId: Readonly<Record<PodKey, string>>;
  readonly people: readonly SeedPerson[];
  readonly lines: readonly Line[];
  readonly goLiveBatchId: string;
  readonly settingsId: string;
  id(key: string): string;
  get(key: string): SeedPerson;
  /** The primary manager's key on a day, if any (open lines, BR-03). */
  managerOn(key: string, day: DayNumber): string | undefined;
  /** The head of the person's department (AZ-78). */
  headOf(dept: DeptKey): string;
}

export const programmeId = (key: ProgrammeKey) => seedId('programme', key);
const pid = (key: string) => seedId('person', key);

const HEADS: Readonly<Record<DeptKey, string>> = {
  tech: 'tech.head',
  product: 'product.head',
  marketing: 'marketing.head',
  people: 'people.hr.sponsor',
  leadership: 'leadership.member.a',
};

interface Change {
  readonly id: string;
  readonly kind: 'joiner' | 'notice' | 'exit' | 'move' | 'hr_correction';
  readonly subject: string;
  readonly by: string;
  readonly role: 'manager' | 'hr_admin';
  readonly requestedOn: DayNumber;
  readonly effectiveOn: DayNumber;
  readonly state: 'requested' | 'scheduled' | 'applied' | 'declined' | 'expired';
  readonly from?: string;
  readonly to?: string;
  readonly decidedOn?: DayNumber;
  readonly reasonCode?: string;
  readonly details?: string;
}

export interface OrgInput {
  readonly asOf: DayNumber;
  /** SHA-256 of the clean go-live export file, which the go-live batch loaded (§A2 "People"). */
  readonly goLiveFileSha256: string;
  readonly goLiveFileNameSha256: string;
}

export function writeOrg(w: SeedWriter, { asOf: A, goLiveFileSha256, goLiveFileNameSha256 }: OrgInput): Org {
  const day = (iso: string) => parseIsoDate(iso);
  const BOOT = day(BOOTSTRAP_ON);
  const LIVE = day(GO_LIVE_ON);
  const at = (d: DayNumber, hh = 10, mm = 0) => ist(d, hh, mm);
  const std = (d: DayNumber, hh = 10) => ({ created_at: at(d, hh), updated_at: at(d, hh) });

  // --- Team changes since go-live (§A2): ids first, so rows can name them ----------------------------------------
  const change = (c: Omit<Change, 'id'>): Change => ({ ...c, id: seedId('team_change', c.kind, c.subject, isoDate(c.effectiveOn)) });
  const EXIT_MANAGER = 'tech.manager.e';
  const changes = {
    rehireExit: change({ kind: 'exit', subject: REHIRE_KEY, by: 'tech.manager.c', role: 'manager', requestedOn: day(REHIRE_EXIT_ON) - 20, effectiveOn: day(REHIRE_EXIT_ON), state: 'applied', reasonCode: 'resignation' }),
    rehireJoin: change({ kind: 'joiner', subject: REHIRE_KEY, by: 'tech.manager.c', role: 'manager', requestedOn: day(REHIRE_REJOIN_ON) - 10, effectiveOn: day(REHIRE_REJOIN_ON), state: 'applied', details: '{"rehire":true}' }),
    correction: change({ kind: 'hr_correction', subject: 'tech.engineer.22', by: 'people.hr.admin.a', role: 'hr_admin', requestedOn: A - 40, effectiveOn: A - 40, state: 'applied', reasonCode: 'line_error', details: '{"field":"primary_manager"}' }),
    declined: change({ kind: 'move', subject: 'tech.engineer.20', by: 'tech.manager.d', role: 'manager', requestedOn: A - 30, effectiveOn: A - 20, state: 'declined', from: 'tech.manager.d', to: 'tech.manager.a', decidedOn: A - 28 }),
    expired: change({ kind: 'move', subject: 'tech.engineer.21', by: 'tech.manager.d', role: 'manager', requestedOn: A - 25, effectiveOn: A - 15, state: 'expired', from: 'tech.manager.d', to: 'tech.manager.b' }),
    podNotice: change({ kind: 'notice', subject: 'pod.b.member.05', by: 'pod.manager.b', role: 'manager', requestedOn: A - 20, effectiveOn: A - 20, state: 'applied', reasonCode: 'resignation' }),
    exit: change({ kind: 'exit', subject: EXIT_MANAGER, by: 'tech.head', role: 'manager', requestedOn: A - 20, effectiveOn: A - 12, state: 'applied', reasonCode: 'resignation' }),
    notice: change({ kind: 'notice', subject: 'tech.engineer.12', by: 'tech.manager.b', role: 'manager', requestedOn: A - 10, effectiveOn: A - 10, state: 'applied', reasonCode: 'resignation' }),
    accepted: change({ kind: 'move', subject: 'tech.engineer.19', by: 'tech.manager.d', role: 'manager', requestedOn: A - 9, effectiveOn: A + 10, state: 'scheduled', from: 'tech.manager.d', to: 'tech.manager.c', decidedOn: A - 6 }),
    joiner: change({ kind: 'joiner', subject: JOINER_KEY, by: 'tech.manager.d', role: 'manager', requestedOn: A - 5, effectiveOn: A + 14, state: 'scheduled' }),
    pending: change({ kind: 'move', subject: 'tech.engineer.18', by: 'tech.manager.c', role: 'manager', requestedOn: A - 3, effectiveOn: A + 7, state: 'requested', from: 'tech.manager.c', to: 'tech.manager.b' }),
  } as const;
  if (A < day(EARLIEST_AS_OF) || A > day(LATEST_AS_OF)) throw new Error(`seed: as-of must be from ${EARLIEST_AS_OF} to ${LATEST_AS_OF}`);

  // --- People -----------------------------------------------------------------------------------------------------
  const people: SeedPerson[] = ROSTER.map((spec) => {
    const base = { spec, id: pid(spec.key) };
    if (spec.key === JOINER_KEY) return { ...base, status: 'pre_joining', joinedOn: isoDate(changes.joiner.effectiveOn), exitedOn: null, onNoticeSince: null };
    if (spec.key === REHIRE_KEY) return { ...base, status: 'active', joinedOn: REHIRE_REJOIN_ON, exitedOn: null, onNoticeSince: null };
    if (spec.key === EXIT_MANAGER) return { ...base, status: 'exited', joinedOn: joinedOn(spec), exitedOn: isoDate(changes.exit.effectiveOn), onNoticeSince: null };
    for (const n of [changes.notice, changes.podNotice]) {
      if (n.subject === spec.key) return { ...base, status: 'on_notice', joinedOn: joinedOn(spec), exitedOn: null, onNoticeSince: isoDate(n.effectiveOn) };
    }
    return { ...base, status: 'active', joinedOn: joinedOn(spec), exitedOn: null, onNoticeSince: null };
  });
  const byKey = new Map(people.map((p) => [p.spec.key, p]));
  const get = (key: string) => {
    const p = byKey.get(key);
    if (!p) throw new Error(`seed: no person ${key}`);
    return p;
  };

  // --- Primary lines (BR-03: [from, to) from 00:00 IST) -----------------------------------------------------------
  const lines: Line[] = [];
  const line = (l: Omit<Line, 'id'>) => lines.push({ ...l, id: seedId('reporting_line', l.person, isoDate(l.from)) });
  const exitEnd = changes.exit.effectiveOn + 1;
  for (const spec of ROSTER) {
    if (!spec.manager || spec.key === JOINER_KEY) continue;
    if (spec.key === REHIRE_KEY) {
      line({ person: spec.key, manager: spec.manager, from: LIVE, to: day(REHIRE_EXIT_ON) + 1, source: 'load' });
      line({ person: spec.key, manager: spec.manager, from: day(REHIRE_REJOIN_ON), to: null, source: 'manager', teamChange: changes.rehireJoin.id });
    } else if (spec.key === changes.correction.subject) {
      line({ person: spec.key, manager: spec.manager, from: LIVE, to: changes.correction.effectiveOn, source: 'load' });
      line({ person: spec.key, manager: 'tech.manager.c', from: changes.correction.effectiveOn, to: null, source: 'hr_correction', teamChange: changes.correction.id });
    } else if (spec.manager === EXIT_MANAGER) {
      // AZ-35: an exited manager's reports move to the manager's own manager the day after the exit
      line({ person: spec.key, manager: spec.manager, from: LIVE, to: exitEnd, source: 'load' });
      line({ person: spec.key, manager: person(EXIT_MANAGER).manager ?? 'tech.head', from: exitEnd, to: null, source: 'succession' });
    } else {
      line({ person: spec.key, manager: spec.manager, from: LIVE, to: spec.key === EXIT_MANAGER ? exitEnd : null, source: 'load' });
    }
  }
  line({ person: JOINER_KEY, manager: changes.joiner.by, from: changes.joiner.requestedOn, to: null, source: 'manager', teamChange: changes.joiner.id });

  const managerOn = (key: string, d: DayNumber) =>
    lines.find((l) => l.person === key && l.from <= d && (l.to === null || d < l.to))?.manager;

  // --- Org units ----------------------------------------------------------------------------------------------------
  const companyId = seedId('org_unit', 'company');
  const deptId = Object.fromEntries(DEPARTMENTS.map((d) => [d.key, seedId('org_unit', 'department', d.key)])) as Record<DeptKey, string>;
  const podId = Object.fromEntries(PODS.map((p) => [p.key, seedId('org_unit', 'pod', p.key)])) as Record<PodKey, string>;
  w.insert('org_unit', { id: companyId, kind: 'company', name: COMPANY_NAME, parent_id: null, hr_system_id: null, source: 'load', ...std(LIVE, 11) });
  for (const d of DEPARTMENTS) {
    w.insert('org_unit', { id: deptId[d.key], kind: 'department', name: d.name, parent_id: companyId, hr_system_id: `hrs-dept-${d.key}`, source: 'load', ...std(LIVE, 11) });
  }
  for (const p of PODS) {
    w.insert('org_unit', { id: podId[p.key], kind: 'pod', name: p.name, parent_id: deptId.marketing, hr_system_id: null, source: 'app', ...std(LIVE, 15) });
  }

  // --- Person rows, identity links and audit references (§A1.2: every new person gets both, AZ-105) ---------------
  const createdOn = (p: SeedPerson) => (p.spec.key === JOINER_KEY ? changes.joiner.requestedOn : p.spec.bootstrap ? BOOT : LIVE);
  for (const p of people) {
    const s = p.spec;
    const created = at(createdOn(p), s.bootstrap ? 10 : 11);
    w.insert('person', {
      id: p.id,
      hr_system_id: s.key === JOINER_KEY ? null : `hrs-${s.number.toLowerCase()}`,
      employee_number: s.number,
      work_email: emailOf(s.key),
      display_name: s.name,
      designation: s.designation,
      designation_key: s.designation.trim().toLowerCase(),
      department_id: deptId[s.dept],
      employment_type: s.type,
      joined_on: p.joinedOn,
      exited_on: p.exitedOn,
      on_notice_since: p.onNoticeSince,
      status: p.status,
      source_hash: null, // the load's hash of the mapped fields: map.ts (WI-LL-11) defines it
      created_via: s.key === JOINER_KEY ? 'manager' : s.bootstrap ? 'bootstrap' : 'load',
      created_at: created,
      updated_at: created,
    });
    // most people have signed in with their work account; the few added more recently have not (they have an invitation: workspace.ts)
    const signedIn = !SEED_INVITED.includes(s.key);
    w.insert('identity_link', signedIn
      ? { person_id: p.id, google_sub: `seed-sub-${s.key}`, bound_email: emailOf(s.key), state: 'active', bound_at: at(createdOn(p) + 1, 9), created_at: created, updated_at: created }
      : { person_id: p.id, google_sub: null, bound_email: null, state: 'unbound', created_at: created, updated_at: created });
    w.insert('person_ref', { ref: seedId('person_ref', s.key), person_id: p.id, created_at: created });
  }

  // --- Approvals and grants (06 §4; AZ-01, AZ-04): two bootstrap grants, the rest approved -----------------------
  const approval = (kind: string, target: string, by: string, approver: string, slot: string, on: DayNumber, subject: string | null, roles: string) => {
    const id = seedId('approval', kind, target);
    w.insert('approval', {
      id,
      kind,
      target_id: target,
      subject_person_id: subject === null ? null : pid(subject),
      requested_by_person_id: pid(by),
      approver_roles_json: roles,
      approvals_needed: 1,
      first_approver_person_id: pid(approver),
      first_approved_at: at(on, 15),
      first_approver_slot: slot,
      state: 'approved',
      expires_at: at(on + 14, 10),
      created_at: at(on, 10),
      updated_at: at(on, 15),
    });
    return id;
  };

  // The go-live load (§A3): held as a first load (step 4), approved by a System admin who isn't the uploader (step 5)
  const goLiveBatchId = seedId('import_batch', 'people', 'go-live');
  const goLiveApproval = approval('people_load', goLiveBatchId, 'people.hr.admin.a', 'tech.sysadmin', 'system_admin', LIVE, null, '["hr_admin","system_admin"]');
  const loaded = ROSTER.filter((s) => s.key !== JOINER_KEY).length;
  w.insert('import_batch', {
    id: goLiveBatchId,
    kind: 'people',
    scope_key: 'people',
    programme_id: null,
    cycle_id: null,
    week_on: null,
    uploader_person_id: pid('people.hr.admin.a'),
    file_sha256: goLiveFileSha256,
    file_name_hash: goLiveFileNameSha256,
    row_count: loaded,
    unit_count: loaded,
    chunks_expected: Math.ceil(loaded / 50),
    chunks_received: Math.ceil(loaded / 50),
    error_units: 0,
    is_correction: 0,
    correction_reason_code: null,
    state: 'committed',
    committed_at: at(LIVE, 11),
    source_retain_until: isoDate(LIVE + 365),
    active_before: 0,
    new_count: loaded - 3, // the three bootstrap people were matched, not new (§A6 question 1 (a))
    update_count: 3,
    exit_count: 0,
    missing_count: 0,
    changed_bp: null, // undefined on an empty database: a first load is always held (§A3 step 4)
    exits_bp: null,
    lines_bp: null,
    held_reason_code: 'first_load',
    approval_id: goLiveApproval,
    apply_cursor_json: '{}',
    created_at: at(LIVE, 9),
    updated_at: at(LIVE, 11),
  });

  const grant = (key: string, role: string, scopeKind: string, scope: readonly string[], on: DayNumber, by: string, approver?: string) => {
    const id = seedId('role_grant', role, key, scope.join(','));
    const approvalId = approver ? approval('role_grant', id, by, approver, 'system_admin', on, key, '["system_admin"]') : null;
    w.insert('role_grant', {
      id,
      person_id: pid(key),
      role,
      scope_kind: scopeKind,
      scope_json: JSON.stringify(scope),
      state: 'active',
      valid_from: isoDate(on),
      valid_to: null,
      requested_by_person_id: pid(by),
      approval_id: approvalId,
      suspended_reason_code: null,
      bootstrap: approver ? 0 : 1,
      ...std(on, 15),
    });
  };
  grant('tech.sysadmin', 'system_admin', 'global', [], BOOT, 'tech.sysadmin');
  grant('people.hr.admin.a', 'hr_admin', 'global', [], BOOT, 'people.hr.admin.a');
  grant('people.hr.admin.b', 'hr_admin', 'global', [], LIVE + 3, 'people.hr.admin.a', 'tech.sysadmin');
  grant('people.hr.sponsor', 'hr_sponsor', 'global', [], LIVE + 3, 'people.hr.admin.a', 'tech.sysadmin');
  grant('people.hrbp', 'hrbp', 'departments', [deptId.tech, deptId.product, deptId.marketing], LIVE + 3, 'people.hr.admin.a', 'tech.sysadmin');
  grant('leadership.member.a', 'leadership_viewer', 'global', [], LIVE + 3, 'people.hr.admin.a', 'tech.sysadmin');
  grant('tech.head', 'tech_lead', 'global', [], LIVE + 3, 'people.hr.admin.a', 'tech.sysadmin');
  const owners: readonly [string, ProgrammeKey][] = [
    ['tech.head', 'tech-growth-checkins'],
    ['product.head', 'product-quarterly-review'],
    ['marketing.head', 'perf-marketing-weekly'],
    ['people.hr.admin.a', 'monthly-checkins'], // "HR admin until a lead is named" (config/programmes/monthly-checkins.yaml)
  ];
  for (const [key, programme] of owners) {
    grant(key, 'programme_owner', 'programme', [programmeId(programme)], LIVE + 4, key === 'people.hr.admin.a' ? 'people.hr.admin.b' : 'people.hr.admin.a', 'tech.sysadmin');
  }

  // --- Team changes ---------------------------------------------------------------------------------------------
  for (const c of Object.values(changes)) {
    w.insert('team_change', {
      id: c.id,
      kind: c.kind,
      subject_person_id: pid(c.subject),
      requested_by_person_id: pid(c.by),
      requested_by_role: c.role,
      from_manager_person_id: c.from ? pid(c.from) : null,
      to_manager_person_id: c.to ? pid(c.to) : null,
      to_department_id: null,
      effective_on: isoDate(c.effectiveOn),
      details_json: c.details ?? '{}',
      reason_code: c.reasonCode ?? null,
      state: c.state,
      decided_by_person_id: c.decidedOn !== undefined && c.to ? pid(c.to) : null,
      decided_at: c.decidedOn !== undefined ? at(c.decidedOn, 12) : null,
      expires_on: c.kind === 'move' ? isoDate(c.requestedOn + 14) : null,
      applied_at: c.state === 'applied' ? at(Math.min(c.effectiveOn, A), 9) : null,
      corrected_by_id: null,
      created_at: at(c.requestedOn, 10),
      updated_at: at(c.decidedOn ?? (c.state === 'applied' ? Math.min(c.effectiveOn, A) : c.state === 'expired' ? c.requestedOn + 14 : c.requestedOn), 12),
    });
  }

  // --- Employment periods, attribute history, memberships, heads, lines and today's graph ----------------------
  const provenance = (teamChange?: string) => (teamChange ? { import_batch_id: null, team_change_id: teamChange } : { import_batch_id: goLiveBatchId, team_change_id: null });
  for (const p of people) {
    const s = p.spec;
    const k = s.key;
    const periods: { from: string; to: string | null; teamChange?: string }[] =
      k === REHIRE_KEY
        ? [{ from: joinedOn(s), to: REHIRE_EXIT_ON }, { from: REHIRE_REJOIN_ON, to: null, teamChange: changes.rehireJoin.id }]
        : k === JOINER_KEY
          ? [{ from: p.joinedOn, to: null, teamChange: changes.joiner.id }]
          : [{ from: p.joinedOn, to: p.exitedOn }];
    for (const e of periods) {
      w.insert('employment_period', { id: seedId('employment_period', k, e.from), person_id: p.id, joined_on: e.from, exited_on: e.to, hr_system_id: k === JOINER_KEY ? null : `hrs-${s.number.toLowerCase()}`, ...provenance(e.teamChange), created_at: at(createdOn(p), 11) });
    }

    // As-of attributes (BR-74): one open row per attribute; status changes close the earlier row
    const start = k === JOINER_KEY ? changes.joiner.requestedOn : LIVE;
    const startChange = k === JOINER_KEY ? changes.joiner.id : undefined;
    const attr = (attribute: string, value: string, from: DayNumber, to: DayNumber | null, teamChange?: string) =>
      w.insert('person_attribute_history', { id: seedId('person_attribute_history', k, attribute, isoDate(from)), person_id: p.id, attribute, value, valid_from: isoDate(from), valid_to: to === null ? null : isoDate(to), ...provenance(teamChange), created_at: at(from, 11) });
    attr('designation_key', s.designation.trim().toLowerCase(), start, null, startChange);
    attr('department_id', deptId[s.dept], start, null, startChange);
    attr('employment_type', s.type, start, null, startChange);
    if (k === REHIRE_KEY) {
      attr('status', 'active', LIVE, day(REHIRE_EXIT_ON) + 1);
      attr('status', 'exited', day(REHIRE_EXIT_ON) + 1, day(REHIRE_REJOIN_ON), changes.rehireExit.id);
      attr('status', 'active', day(REHIRE_REJOIN_ON), null, changes.rehireJoin.id);
    } else if (p.status === 'on_notice') {
      const n = k === changes.notice.subject ? changes.notice : changes.podNotice;
      attr('status', 'active', LIVE, n.effectiveOn);
      attr('status', 'on_notice', n.effectiveOn, null, n.id);
    } else if (p.status === 'exited') {
      attr('status', 'active', LIVE, exitEnd);
      attr('status', 'exited', exitEnd, null, changes.exit.id);
    } else {
      attr('status', p.status, start, null, startChange);
    }

    // Department membership (the load, or the manager's joiner); pod membership is the owner's roster (D25)
    if (k === REHIRE_KEY) {
      w.insert('person_org_unit', { id: seedId('person_org_unit', k, 'department', GO_LIVE_ON), person_id: p.id, org_unit_id: deptId[s.dept], kind: 'department', valid_from: GO_LIVE_ON, valid_to: isoDate(day(REHIRE_EXIT_ON) + 1), source: 'load', ...provenance(), set_by_person_id: null, created_at: at(LIVE, 11) });
      w.insert('person_org_unit', { id: seedId('person_org_unit', k, 'department', REHIRE_REJOIN_ON), person_id: p.id, org_unit_id: deptId[s.dept], kind: 'department', valid_from: REHIRE_REJOIN_ON, valid_to: null, source: 'manager', ...provenance(changes.rehireJoin.id), set_by_person_id: pid('tech.manager.c'), created_at: at(day(REHIRE_REJOIN_ON), 9) });
    } else {
      w.insert('person_org_unit', { id: seedId('person_org_unit', k, 'department', isoDate(start)), person_id: p.id, org_unit_id: deptId[s.dept], kind: 'department', valid_from: isoDate(start), valid_to: p.status === 'exited' ? isoDate(exitEnd) : null, source: k === JOINER_KEY ? 'manager' : 'load', ...provenance(startChange), set_by_person_id: k === JOINER_KEY ? pid(changes.joiner.by) : null, created_at: at(start, 11) });
    }
    if (s.pod) {
      w.insert('person_org_unit', { id: seedId('person_org_unit', k, 'pod', GO_LIVE_ON), person_id: p.id, org_unit_id: podId[s.pod], kind: 'pod', valid_from: GO_LIVE_ON, valid_to: null, source: 'app', import_batch_id: null, team_change_id: null, set_by_person_id: pid('marketing.head'), created_at: at(LIVE, 15) });
    }
  }
  for (const d of DEPARTMENTS) {
    w.insert('org_unit_head', { id: seedId('org_unit_head', d.key), org_unit_id: deptId[d.key], head_person_id: pid(HEADS[d.key]), valid_from: GO_LIVE_ON, valid_to: null, source: 'load', created_at: at(LIVE, 11) });
  }
  for (const l of lines) {
    w.insert('reporting_line', {
      id: l.id,
      person_id: pid(l.person),
      manager_person_id: pid(l.manager),
      kind: 'primary',
      valid_from: isoDate(l.from),
      valid_to: l.to === null ? null : isoDate(l.to),
      voided_at: null,
      source: l.source,
      ...(l.source === 'load' ? provenance() : { import_batch_id: null, team_change_id: l.teamChange ?? null }),
      reason_code: l.reasonCode ?? null,
      created_at: at(l.source === 'load' ? LIVE : l.from, 11),
    });
  }
  // Today's primary graph (07 §5.6): a depth-0 row for everyone, then each ancestor up the open lines
  for (const p of people) {
    w.insert('org_ancestor', { ancestor_id: p.id, descendant_id: p.id, depth: 0 });
    const seen = new Set([p.spec.key]);
    for (let m = managerOn(p.spec.key, A), depth = 1; m !== undefined; m = managerOn(m, A), depth++) {
      if (seen.has(m)) throw new Error(`seed: manager loop at ${m}`);
      seen.add(m);
      w.insert('org_ancestor', { ancestor_id: pid(m), descendant_id: p.id, depth });
    }
  }

  // --- Company settings version 1 and the two singletons (08 §A1.3, §A2) ------------------------------------------
  // edited_by_person_id is NOT NULL and the deploy has no signed-in person: the seed's System admin (§A6 question 1).
  const settingsId = seedId('company_settings_version', 1);
  const v1 = bootstrapCompanySettingsRow(settingsId);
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
    edited_by_person_id: pid('tech.sysadmin'),
    needs_hr_sponsor: 0,
    approval_id: null,
    bootstrap: 1,
    approved_at: at(BOOT, 10),
    ...std(BOOT, 10),
  });
  w.insert('access_mode', { id: 1, mode: 'normal', reason_code: null, set_by_person_id: null, ...std(BOOT, 10) });
  w.insert('maintenance_mode', { id: 1, writes_frozen: 0, notice_from: null, notice_to: null, notice_code: null, set_by_person_id: null, ...std(BOOT, 10) });
  // §A1.8, §A6 question 10: the seed turns D34's counts on
  w.insert('feature_flag', { key: 'd34_counts_per_level', enabled: 1, scope_json: '{}', decision_ref: 'D34', set_by_person_id: pid('tech.sysadmin'), ...std(BOOT, 10) });

  return {
    asOf: A,
    companyId,
    deptId,
    podId,
    people,
    lines,
    goLiveBatchId,
    settingsId,
    id: pid,
    get,
    managerOn,
    headOf: (dept) => HEADS[dept],
  };
}
