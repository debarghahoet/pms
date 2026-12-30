// The rule triggers of db/migrations/0002_rule_triggers.sql (08 §3.14 and §A1.10), each proved against a
// migrated local D1, plus the three texts platform/db reads: the guard's CHECK `guard_failed`, the
// version trigger's `stale` and the partial unique `audit_event.dedupe_key` (classify.ts). Synthetic rows only.
import { classifyD1Error } from '@pms/platform/db';
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCHEMA_QUERY, type SchemaRow } from './expected-schema.ts';
import { applyMigrations } from './test-migrations.ts';

const T = '2027-04-05T04:30:00.000Z';
const FUTURE = '2999-01-01T00:00:00.000Z';
const PAST = '2020-01-01T00:00:00.000Z';
const SHA = (c: string) => c.repeat(64);

const RULE_TRIGGERS = [
  'trg_ack_no_delete',
  'trg_ack_no_update',
  'trg_assignment_event_no_delete',
  'trg_assignment_event_no_update',
  'trg_audit_event_no_update',
  'trg_audit_event_retention',
  'trg_company_settings_version_no_delete',
  'trg_company_settings_version_rules',
  'trg_cycle_settings_pinned',
  'trg_export_row_no_delete',
  'trg_export_row_no_update',
  'trg_goal_version_no_delete',
  'trg_goal_version_no_update',
  'trg_key_result_in_half',
  'trg_key_result_in_half_upd',
  'trg_metric_actual_no_delete',
  'trg_metric_actual_no_update',
  'trg_outcome_release_rules',
  'trg_outcome_version_no_delete',
  'trg_outcome_version_no_update',
  'trg_person_pms_employee_id_assign',
  'trg_person_pms_employee_id_fixed',
  'trg_programme_version_no_delete',
  'trg_programme_version_rules',
  'trg_rating_def_version_no_delete',
  'trg_rating_def_version_rules',
  'trg_record_version_no_delete',
  'trg_record_version_no_update',
  'trg_reporting_line_no_overlap',
  'trg_reporting_line_update_rules',
  'trg_team_change_no_delete',
  'trg_team_change_rules',
];

const stmt = (text: string, ...binds: unknown[]) => env.DB.prepare(text).bind(...binds);
const ok = async (text: string, ...binds: unknown[]) => {
  await stmt(text, ...binds).run();
};
/** The statement fails, and D1's message carries `text` (a RAISE message or a constraint's name). */
const fails = async (text: string, binds: unknown[], message: string) => {
  await expect(stmt(text, ...binds).run()).rejects.toThrow(message);
};
async function errorOf(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected the statement to fail');
}

async function person(id: string): Promise<void> {
  await ok(
    `INSERT INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at)
     VALUES (?, ?, ?, 'employee', 'active', 'load', ?, ?)`,
    id,
    `${id}@`, // the CHECK needs a lower-case value with @ after the first character; no address
    `Synthetic ${id}`,
    T,
    T,
  );
}

async function outcome(id: string, subject: string, state: string, deptHead = 'off', releaseOn: string | null = null) {
  await ok(
    `INSERT INTO outcome (id, kind, programme_id, cycle_id, subject_person_id, reviewer_person_id, period_from,
       period_to, moment, state, dept_head_state, release_on, created_at, updated_at)
     VALUES (?, 'company_rating', 'prog-1', 'cyc-1', ?, 'mgr-a', '2027-04-01', '2027-06-30', 'annual', ?, ?, ?, ?, ?)`,
    id,
    subject,
    state,
    deptHead,
    releaseOn,
    T,
    T,
  );
}

beforeAll(async () => {
  await applyMigrations(env.DB);
  for (const id of ['mgr-a', 'mgr-b', 'hr-a', 'emp-a', 'emp-b', 'emp-c', 'emp-d', 'emp-e']) await person(id);
  await ok(
    `INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES
       ('ou-root', 'company', 'Root', NULL, 'load', ?1, ?1), ('ou-dept', 'department', 'Dept', 'ou-root', 'load', ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO programme (id, key, kind, state, created_at, updated_at) VALUES ('prog-1', 'test-programme', 'team', 'live', ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO programme_version (id, programme_id, seq, kind, schema_version, definition_json, sha256, source_commit,
       authored_by_email, validation_json, state, published_by_person_id, published_at, created_at)
     VALUES ('pv-1', 'prog-1', 1, 'full', 1, '{}', ?1, 'c0', 'author-1', '[]', 'published', 'hr-a', ?2, ?2)`,
    SHA('a'),
    T,
  );
  await ok(
    `INSERT INTO company_settings_version (id, seq, schema_version, values_json, state, effective_from_on, reason,
       edited_by_person_id, bootstrap, created_at, updated_at)
     VALUES ('csv-1', 1, 1, '{}', 'approved', '2027-04-01', 'Bootstrap', 'hr-a', 1, ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO cycle (id, programme_id, programme_version_id, company_settings_version_id, family_key, kind, period_key,
       period_from, period_to, reference_on, state, created_at, updated_at)
     VALUES ('cyc-1', 'prog-1', 'pv-1', 'csv-1', 'annual', 'rating', 'FY2027', '2027-04-01', '2028-03-31', '2027-04-01',
       'open', ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO cycle_window (id, cycle_id, window_key, open_at, due_at, close_at, state, created_at, updated_at)
     VALUES ('win-1', 'cyc-1', 'main', ?1, ?1, ?1, 'open', ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO assignment (id, cycle_id, window_id, programme_id, component_key, kind, subject_person_id,
       accountable_person_id, actor_role, state, due_at, close_at, created_at, updated_at)
     VALUES ('asg-1', 'cyc-1', 'win-1', 'prog-1', 'review', 'manager_review', 'emp-a', 'mgr-a', 'reviewer', 'pending',
       ?1, ?1, ?1, ?1)`,
    T,
  );
  await ok(
    `INSERT INTO record (id, kind, programme_id, programme_version_id, component_key, subject_person_id, author_person_id,
       accountable_person_id, record_on, state, current_seq, created_at, updated_at)
     VALUES ('rec-1', 'checkin', 'prog-1', 'pv-1', 'checkin', 'emp-a', 'mgr-a', 'mgr-a', '2027-04-05', 'submitted', 1, ?1, ?1)`,
    T,
  );
});

describe('db/migrations rule triggers on a local D1', () => {
  it('are exactly the 30 of 08 §3.14 and §A1.10, and the two of the PMS employee ID (migration 0019)', async () => {
    const { results } = await env.DB.prepare(SCHEMA_QUERY).all<SchemaRow>();
    const rule = results
      .filter((r) => r.type === 'trigger' && !/^trg_[a-z0-9_]+_version$/.test(r.name))
      .map((r) => r.name)
      .sort();
    expect(rule).toEqual(RULE_TRIGGERS);
  });

  it('trg_reporting_line_no_overlap: no two primary lines on one date (BR-03, BR-04)', async () => {
    const line = `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
                  VALUES (?, 'emp-a', ?, ?, ?, ?, 'succession', ?)`;
    await ok(line, 'rl-1', 'mgr-a', 'primary', '2027-01-01', null, T);
    await fails(line, ['rl-2', 'mgr-b', 'primary', '2026-06-01', '2027-02-01', T], 'line_overlap');
    await ok(line, 'rl-3', 'mgr-b', 'primary', '2026-01-01', '2027-01-01', T); // ends as rl-1 starts
    await ok(line, 'rl-4', 'mgr-b', 'dotted', '2027-02-01', null, T);
  });

  it('trg_reporting_line_update_rules: a line only closes, closes earlier or is voided (BR-03)', async () => {
    const line = `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, source, created_at)
                  VALUES ('rl-u', 'emp-b', 'mgr-a', 'primary', '2027-01-01', 'succession', ?)`;
    await ok(line, T);
    const set = (assignment: string) => `UPDATE reporting_line SET ${assignment} WHERE id = 'rl-u'`;
    await fails(set(`manager_person_id = 'mgr-b'`), [], 'line_rules');
    await fails(set(`valid_from = '2027-02-01'`), [], 'line_rules');
    await ok(set(`valid_to = '2027-08-01'`)); // closes
    await fails(set(`valid_to = '2027-09-01'`), [], 'line_rules');
    await fails(set('valid_to = NULL'), [], 'line_rules');
    await ok(set(`valid_to = '2027-07-01'`)); // closes earlier
    await ok(set(`voided_at = '${T}'`));
    await fails(set(`valid_to = '2027-06-01'`), [], 'line_rules');
  });

  it('trg_audit_event_no_update and trg_audit_event_retention: append-only, kept a year (AZ-104, AZ-105)', async () => {
    const event = `INSERT INTO audit_event (event_id, occurred_at, actor_type, action, resource_type, decision)
                   VALUES (?, ?, 'system', 'test.write', 'test', 'allow')`;
    await ok(event, 'ev-new', FUTURE);
    await ok(event, 'ev-old', PAST);
    await fails(`UPDATE audit_event SET reason_code = 'x' WHERE event_id = 'ev-new'`, [], 'append_only');
    await fails(`DELETE FROM audit_event WHERE event_id = 'ev-new'`, [], 'retention');
    await ok(`DELETE FROM audit_event WHERE event_id = 'ev-old'`);
  });

  it.each([
    ['record_version', 'record_version', `record_id = 'rec-1' AND seq = 1`],
    ['outcome_version', 'outcome_version', `outcome_id = 'out-v' AND seq = 1`],
    ['export_row', 'export_row', `export_batch_id = 'exp-1' AND row_no = 1`],
    ['metric_actual', 'metric_actual', `subject_person_id = 'emp-a' AND week_on = '2027-04-05' AND seq = 1`],
    ['ack', 'acknowledgement', `id = 'ack-1'`],
    ['assignment_event', 'assignment_event', `id = 'aev-1'`],
    ['goal_version', 'goal_version', `goal_id = 'goal-1' AND seq = 1`],
  ])('trg_%s_no_update and _no_delete: %s rows are immutable (BR-32, D59)', async (_trigger, table, where) => {
    await immutableRow(table);
    await fails(`UPDATE ${table} SET subject_person_id = subject_person_id WHERE ${where}`, [], 'immutable');
    await fails(`DELETE FROM ${table} WHERE ${where}`, [], 'immutable');
  });

  it('trg_programme_version_rules and _no_delete: published only becomes superseded (LL-22)', async () => {
    await ok(
      `INSERT INTO programme_version (id, programme_id, seq, kind, schema_version, definition_json, sha256, source_commit,
         authored_by_email, validation_json, state, published_by_person_id, published_at, created_at)
       VALUES (?, 'prog-1', ?, 'full', 1, '{}', ?, 'c0', 'author-1', '[]', ?, ?, ?, ?)`,
      'pv-2', 2, SHA('b'), 'published', 'hr-a', T, T,
    );
    await fails(`UPDATE programme_version SET definition_json = '{"a":1}' WHERE id = 'pv-2'`, [], 'immutable');
    await ok(`UPDATE programme_version SET state = 'superseded' WHERE id = 'pv-2'`);
    await fails(`UPDATE programme_version SET state = 'published' WHERE id = 'pv-2'`, [], 'immutable');
    await fails(`DELETE FROM programme_version WHERE id = 'pv-2'`, [], 'immutable');
    await ok(
      `INSERT INTO programme_version (id, programme_id, seq, kind, schema_version, definition_json, sha256, source_commit,
         authored_by_email, validation_json, state, created_at)
       VALUES ('pv-3', 'prog-1', 3, 'full', 1, '{}', ?, 'c0', 'author-1', '[]', 'draft', ?)`,
      SHA('c'), T,
    );
    await ok(`UPDATE programme_version SET definition_json = '{"a":1}' WHERE id = 'pv-3'`);
    await ok(`DELETE FROM programme_version WHERE id = 'pv-3'`);
  });

  it('trg_rating_def_version_rules and _no_delete: published only becomes superseded (LL-22)', async () => {
    await ok(`INSERT INTO rating_definition (id, key, created_at, updated_at) VALUES ('rd-1', 'company_rating', ?1, ?1)`, T);
    const version = `INSERT INTO rating_definition_version (id, rating_definition_id, seq, schema_version, definition_json,
                       sha256, source_commit, authored_by_email, state, created_at)
                     VALUES (?, 'rd-1', ?, 1, '{}', ?, 'c0', 'author-1', ?, ?)`;
    await ok(version, 'rdv-1', 1, SHA('a'), 'published', T);
    await fails(`UPDATE rating_definition_version SET definition_json = '{"a":1}' WHERE id = 'rdv-1'`, [], 'immutable');
    await ok(`UPDATE rating_definition_version SET state = 'superseded' WHERE id = 'rdv-1'`);
    await fails(`DELETE FROM rating_definition_version WHERE id = 'rdv-1'`, [], 'immutable');
    await ok(version, 'rdv-2', 2, SHA('b'), 'draft', T);
    await ok(`DELETE FROM rating_definition_version WHERE id = 'rdv-2'`);
  });

  it('trg_outcome_release_rules: the release gate (PM-12, PM-13, AZ-55 c)', async () => {
    const release = `UPDATE outcome SET state = 'released', released_at = ?, version = version + 1 WHERE id = ?`;
    await outcome('out-draft', 'emp-b', 'draft');
    await outcome('out-pending', 'emp-c', 'approved', 'pending');
    await outcome('out-later', 'emp-d', 'approved', 'approved', '2999-01-01');
    await outcome('out-due', 'emp-e', 'approved', 'not_required', '2020-01-01');
    await fails(release, [T, 'out-draft'], 'release_gate');
    await fails(release, [T, 'out-pending'], 'release_gate');
    await fails(release, [T, 'out-later'], 'release_gate');
    await ok(release, T, 'out-due');
  });

  it('trg_team_change_rules and _no_delete: a decided change is history; HR corrections link back (D10, D50)', async () => {
    const change = `INSERT INTO team_change (id, kind, subject_person_id, requested_by_person_id, requested_by_role,
                      from_manager_person_id, to_manager_person_id, effective_on, expires_on, reason_code, state,
                      created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, '2027-05-01', ?, ?, ?, ?, ?)`;
    await ok(change, 'tc-1', 'notice', 'emp-a', 'mgr-a', 'manager', null, null, null, null, 'applied', T, T);
    await ok(change, 'tc-hr', 'hr_correction', 'emp-a', 'hr-a', 'hr_admin', null, null, null, 'fix', 'applied', T, T);
    await ok(change, 'tc-move', 'move', 'emp-b', 'mgr-a', 'manager', 'mgr-a', 'mgr-b', '2027-05-15', null, 'requested', T, T);
    const update = (assignment: string) => `UPDATE team_change SET ${assignment}, version = version + 1 WHERE id = ?`;
    await fails(update(`state = 'withdrawn'`), ['tc-1'], 'immutable');
    await fails(update(`effective_on = '2027-05-02'`), ['tc-1'], 'immutable');
    await ok(update(`corrected_by_id = 'tc-hr'`), 'tc-1');
    await fails(update('corrected_by_id = NULL'), ['tc-1'], 'immutable');
    await ok(update(`state = 'applied', decided_by_person_id = 'mgr-b', decided_at = '${T}'`), 'tc-move'); // accepted
    await fails(`DELETE FROM team_change WHERE id = 'tc-hr'`, [], 'immutable');
  });

  it('trg_company_settings_version_rules and _no_delete: an approved version never changes (13 §2.1)', async () => {
    await fails(
      `UPDATE company_settings_version SET reason = 'Changed', version = version + 1 WHERE id = 'csv-1'`,
      [],
      'immutable',
    );
    await fails(`DELETE FROM company_settings_version WHERE id = 'csv-1'`, [], 'immutable');
    await ok(
      `INSERT INTO company_settings_version (id, seq, schema_version, values_json, state, reason, edited_by_person_id,
         created_at, updated_at)
       VALUES ('csv-draft', 2, 1, '{}', 'draft', 'Draft', 'hr-a', ?1, ?1)`,
      T,
    );
    await ok(`UPDATE company_settings_version SET reason = 'Edited', version = version + 1 WHERE id = 'csv-draft'`);
    await ok(`DELETE FROM company_settings_version WHERE id = 'csv-draft'`);
  });

  it('trg_cycle_settings_pinned: a cycle keeps the version it opened with (13 §2.2, BR-10)', async () => {
    await ok(
      `INSERT INTO company_settings_version (id, seq, schema_version, values_json, state, reason, edited_by_person_id,
         created_at, updated_at)
       VALUES ('csv-other', 3, 1, '{}', 'rejected', 'Other', 'hr-a', ?1, ?1)`,
      T,
    );
    await ok(
      `INSERT INTO cycle (id, programme_id, programme_version_id, company_settings_version_id, family_key, kind, period_key,
         period_from, period_to, reference_on, state, created_at, updated_at)
       VALUES ('cyc-s', 'prog-1', 'pv-1', 'csv-1', 'monthly', 'checkin', '2027-05', '2027-05-01', '2027-05-31',
         '2027-05-01', 'scheduled', ?1, ?1)`,
      T,
    );
    const repin = `UPDATE cycle SET company_settings_version_id = 'csv-other', version = version + 1 WHERE id = ?`;
    await ok(repin, 'cyc-s');
    await fails(repin, ['cyc-1'], 'pinned');
    await ok(`UPDATE cycle SET company_settings_version_id = 'csv-1', version = version + 1 WHERE id = 'cyc-1'`);
  });

  it('trg_key_result_in_half and _upd: a key result lies inside its objective (CFG-055)', async () => {
    await ok(
      `INSERT INTO objective (id, period_key, period_from, period_to, company_settings_version_id, ordinal, title, state,
         set_by_person_id, created_at, updated_at)
       VALUES ('obj-1', 'FY2027-H1', '2027-04-01', '2027-09-30', 'csv-1', 1, 'Objective', 'published', 'hr-a', ?1, ?1)`,
      T,
    );
    const kr = `INSERT INTO key_result (id, objective_id, org_unit_id, period_key, period_from, period_to, ordinal, title,
                  state, set_by_person_id, created_at, updated_at)
                VALUES (?, 'obj-1', 'ou-dept', ?, ?, ?, ?, 'Key result', 'published', 'mgr-a', ?, ?)`;
    await ok(kr, 'kr-1', 'FY2027-Q1', '2027-04-01', '2027-06-30', 1, T, T);
    await fails(kr, ['kr-2', 'FY2027-Q3', '2027-10-01', '2027-12-31', 2, T, T], 'kr_outside_objective');
    await fails(
      `UPDATE key_result SET period_to = '2027-10-31', version = version + 1 WHERE id = 'kr-1'`,
      [],
      'kr_outside_objective',
    );
    await ok(`UPDATE key_result SET title = 'Renamed', version = version + 1 WHERE id = 'kr-1'`);
  });

  it('keep the texts platform/db reads: guard_failed, stale and the dedupe key (classify.ts)', async () => {
    const guard = `INSERT INTO batch_guard (code) SELECT 'manager_loop' WHERE ?`;
    await ok(guard, 0);
    expect(classifyD1Error(await errorOf(stmt(guard, 1).run())).kind).toBe('guard_failed');

    const rename = `UPDATE person SET display_name = 'Renamed', version = ? WHERE id = 'emp-e'`;
    // a new person is at version 2: giving it its PMS employee ID was its first update (migration 0019)
    expect(classifyD1Error(await errorOf(stmt(rename, 2).run())).kind).toBe('stale');
    await ok(rename, 3);

    const event = `INSERT INTO audit_event (event_id, occurred_at, actor_type, action, resource_type, decision, dedupe_key)
                   VALUES (?, ?, 'person', 'test.write', 'test', 'allow', ?)`;
    await ok(event, 'ev-k1', T, 'idem:k1');
    await ok(event, 'ev-n1', T, null);
    await ok(event, 'ev-n2', T, null); // partial: NULL keys never collide
    expect(classifyD1Error(await errorOf(stmt(event, 'ev-k2', T, 'idem:k1').run())).kind).toBe('idempotent_replay');
    const replay = await stmt(
      `${event} ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      'ev-k3',
      T,
      'idem:k1',
    ).run();
    expect(replay.meta.changes).toBe(0);
  });
});

/** One row of each immutable table, written once (the parents are in beforeAll). */
async function immutableRow(table: string): Promise<void> {
  switch (table) {
    case 'record_version':
      return ok(
        `INSERT INTO record_version (record_id, seq, subject_person_id, record_on, content_ct, submitted_by_person_id,
           submitted_at) VALUES ('rec-1', 1, 'emp-a', '2027-04-05', 'v1.dk2027.iv.ct', 'mgr-a', ?)`,
        T,
      );
    case 'outcome_version':
      await outcome('out-v', 'emp-a', 'submitted');
      return ok(
        `INSERT INTO outcome_version (outcome_id, seq, subject_person_id, period_to, rating, submitted_by_person_id,
           submitted_at) VALUES ('out-v', 1, 'emp-a', '2027-06-30', 3, 'mgr-a', ?)`,
        T,
      );
    case 'export_row':
      await ok(
        `INSERT INTO export_batch (id, series, seq, exporter_person_id, purpose_code, params_json, row_count, csv_sha256,
           state, created_at) VALUES ('exp-1', 'weekly', 1, 'hr-a', 'test', '{}', 1, ?, 'published', ?)`,
        SHA('d'),
        T,
      );
      return ok(
        `INSERT INTO export_row (export_batch_id, row_no, subject_person_id, source_json, values_json, row_sha256)
         VALUES ('exp-1', 1, 'emp-a', '{}', '{}', ?)`,
        SHA('e'),
      );
    case 'metric_actual':
      return ok(
        `INSERT INTO metric_actual (subject_person_id, week_on, seq, cycle_id, programme_id, source, entered_by_person_id,
           values_json, created_at) VALUES ('emp-a', '2027-04-05', 1, 'cyc-1', 'prog-1', 'entry', 'mgr-a', '{}', ?)`,
        T,
      );
    case 'acknowledgement':
      return ok(
        `INSERT INTO acknowledgement (id, target_type, target_id, target_seq, subject_person_id, acknowledged_at, due_on,
           late) VALUES ('ack-1', 'record', 'rec-1', 1, 'emp-a', ?, '2027-04-12', 0)`,
        T,
      );
    case 'assignment_event':
      return ok(
        `INSERT INTO assignment_event (id, assignment_id, subject_person_id, event, actor_type, occurred_at)
         VALUES ('aev-1', 'asg-1', 'emp-a', 'created', 'system', ?)`,
        T,
      );
    case 'goal_version':
      await ok(
        `INSERT INTO goal (id, programme_id, programme_version_id, subject_person_id, accountable_person_id, period_key,
           ordinal, state, current_seq, created_at, updated_at)
         VALUES ('goal-1', 'prog-1', 'pv-1', 'emp-a', 'mgr-a', 'FY2027-Q1', 1, 'agreed', 1, ?1, ?1)`,
        T,
      );
      return ok(
        `INSERT INTO goal_version (goal_id, seq, subject_person_id, content_ct, agreed_by_person_id, agreed_at)
         VALUES ('goal-1', 1, 'emp-a', 'v1.dk2027.iv.ct', 'mgr-a', ?)`,
        T,
      );
    default:
      throw new Error(`no fixture for ${table}`);
  }
}
