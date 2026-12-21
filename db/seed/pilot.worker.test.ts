// The pilot demo layer (pilot branch only) on a migrated local D1, applied after the base seed as CI applies its files: counts, levels in 1 to 4,
// months and periods in their shapes, every KPI's person reporting to whoever assigned it, a second run writing nothing, the layer sealed, and
// the pilot's own endpoints reading it back as the personas see it.
import { env } from 'cloudflare:test';
import { PILOT_LEVELS, PILOT_SF_LEGACY_QUESTIONS, type PilotKpiView, type PilotNotificationCount, type PilotNotificationList, type PilotOrgTreeResponse, type PilotSelfFeedbackMine, type PilotTeam } from '@pms/contracts/api';
import { periodOf } from '../../packages/contracts/api/pilot-periods.ts';
import { kpisEndpoints } from '../../modules/pilot/kpis/endpoints.ts';
import { notifyEndpoints } from '../../modules/pilot/notify/endpoints.ts';
import { runReminders, settleAll } from '../../modules/pilot/notify/reminders.ts';
import { pilotOrgEndpoints } from '../../modules/pilot/org/endpoints.ts';
import { selfFeedbackEndpoints } from '../../modules/pilot/self-feedback/endpoints.ts';
import { call, ctxFor } from '../../modules/workspace/core/testkit.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Seed } from './build.ts';
import { DEPARTMENT_PERIODS, KPI_PLANS, NOTIFICATION_PLANS, SELF_FEEDBACK_PLANS, writePilot } from './pilot.ts';
import { ORG_MISMATCHES, ORG_PODS, ORG_POSITIONS } from './pilot-org.ts';
import { pilotStatements } from './pilot-sql.ts';
import { NOTES, PRODUCT_QUESTIONS, RATING_BY_LEVEL } from './pilot-text.ts';
import { currentKek } from './seal.ts';
import { applyStatements, seedTestDatabase, TEST_KEK } from './testkit.ts';

let seed: Seed;
let pilot: string[];
const rows = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;
const one = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<T>()) as T;
const count = async (table: string) => (await one<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)).n;

beforeAll(async () => {
  seed = await seedTestDatabase(env.DB);
  const kek = currentKek(TEST_KEK);
  if (!kek) throw new Error('no test KEK');
  pilot = await pilotStatements(seed, kek);
  await applyStatements(env.DB, pilot);
});

describe('the pilot layer', () => {
  it('writes one row for each planned KPI, and its notes and ratings in the shapes the tables check', async () => {
    expect(await count('pilot_kpi')).toBe(KPI_PLANS.length);
    expect(await count('pilot_kpi_month')).toBe(KPI_PLANS.reduce((sum, p) => sum + p.notes.length, 0));
    expect(await count('pilot_kpi_rating')).toBeGreaterThan(15);
    expect(await count('pilot_self_feedback')).toBe(SELF_FEEDBACK_PLANS.length);
    expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it("keeps every manager's level in 1 to 4, gives no level of the person's, and keeps every month as YYYY-MM", async () => {
    const levels = await rows<{ level: number }>('SELECT level FROM pilot_kpi_rating');
    expect(levels.length).toBeGreaterThan(15);
    expect(await rows('SELECT 1 FROM pilot_kpi_month WHERE self_level IS NOT NULL UNION ALL SELECT 1 FROM pilot_self_feedback WHERE self_level IS NOT NULL')).toEqual([]);
    for (const { level } of levels) expect([1, 2, 3, 4]).toContain(level);
    const used = new Set(levels.map((l) => l.level));
    expect(used.size).toBe(4); // varied: every label shows somewhere
    for (const { month } of await rows<{ month: string }>('SELECT month FROM pilot_kpi_month')) expect(month).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it("never opens a note or a rating's text with a level's label", () => {
    const texts = [...NOTES, ...Object.values(RATING_BY_LEVEL).flat()];
    for (const text of texts) for (const { label } of PILOT_LEVELS) expect(text.toLowerCase().startsWith(label.toLowerCase()), text).toBe(false);
    expect(PILOT_LEVELS.map((l) => l.label)).toEqual(['Not started', 'Off track', 'On track', 'Beyond expectations']);
  });

  it('rates each KPI for a period of its own kind, never in the future, and only for periods that have ended', async () => {
    const ratings = await rows<{ period: string; period_id: string; rated_at: string }>(
      `SELECT k.period, r.period_id, r.rated_at FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id`,
    );
    for (const r of ratings) {
      const parts = periodOf(r.period_id);
      expect(parts?.kind, r.period_id).toBe(r.period);
      expect(r.rated_at <= `${seed.asOf}T23:59:59.999Z`, r.rated_at).toBe(true);
      expect(`${parts?.last}-31` < `${seed.asOf.slice(0, 7)}-32`).toBe(true);
      expect(parts?.last && parts.last < seed.asOf.slice(0, 7)).toBe(true);
    }
  });

  it('makes every KPI by its own person (own) or by their direct manager (assigned)', async () => {
    const kpis = await rows<{ person_id: string; created_by: string; origin: string; manager: string | null }>(
      `SELECT k.person_id, k.created_by, k.origin,
              (SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = k.person_id AND rl.kind = 'primary' AND rl.valid_to IS NULL) AS manager
         FROM pilot_kpi k`,
    );
    expect(kpis.some((k) => k.origin === 'own')).toBe(true);
    for (const k of kpis) expect(k.origin === 'own' ? k.created_by : k.manager, JSON.stringify(k)).toBe(k.origin === 'own' ? k.person_id : k.created_by);
    // a rating is by the person's direct manager
    for (const r of await rows<{ rated_by: string; manager: string }>(
      `SELECT r.rated_by, (SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = k.person_id AND rl.kind = 'primary' AND rl.valid_to IS NULL) AS manager
         FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id`,
    ))
      expect(r.rated_by).toBe(r.manager);
  });

  it("gives Tech Engineer 07 a monthly, a quarterly and a half-yearly KPI from their manager, and Product Member 01 mostly quarterly ones", async () => {
    const byPerson = async (key: string) =>
      rows<{ period: string; origin: string }>(`SELECT period, origin FROM pilot_kpi WHERE person_id = ?1 ORDER BY origin, period`, seed.org.id(key));
    const tech = await byPerson('tech.engineer.07');
    expect(tech.filter((k) => k.origin === 'assigned').map((k) => k.period).sort()).toEqual(['half_yearly', 'monthly', 'quarterly']);
    expect(tech.filter((k) => k.origin === 'own')).toHaveLength(2);
    const prod = (await byPerson('product.member.01')).filter((k) => k.origin === 'assigned');
    expect(prod.filter((k) => k.period === 'quarterly').length).toBeGreaterThan(prod.length / 2);
  });

  it('leaves the current period unrated, so it shows as To rate', async () => {
    const current = await rows<{ n: number }>(
      `SELECT count(*) AS n FROM pilot_kpi_rating WHERE period_id IN (?1, ?2)`,
      seed.asOf.slice(0, 7),
      `${seed.asOf.slice(0, 4)}-Q${Math.floor((Number(seed.asOf.slice(5, 7)) - 1) / 3) + 1}`,
    );
    expect(current[0]?.n).toBe(0);
  });

  it('gives Tech and Product their default periods and check-in cadences', async () => {
    const found = await rows<{ name: string; period: string; checkin: string }>(
      `SELECT u.name, d.period, d.checkin FROM pilot_department_period d JOIN org_unit u ON u.id = d.org_unit_id ORDER BY u.name`,
    );
    expect(found).toEqual(DEPARTMENT_PERIODS.map((d) => ({ name: d.dept === 'tech' ? 'Tech' : 'Product', period: d.period, checkin: d.checkin })).sort((a, b) => (a.name < b.name ? -1 : 1)));
    expect(found.find((d) => d.name === 'Product')?.checkin).toBe('quarterly');
  });

  it('varies the check-in cadences: the department default unless a KPI names another, with some bimonthly and some quarterly', async () => {
    const all = await rows<{ person: string; checkin: string }>(`SELECT p.work_email AS person, k.checkin FROM pilot_kpi k JOIN person p ON p.id = k.person_id`);
    const counts = (kind: string) => all.filter((k) => k.checkin === kind).length;
    expect(counts('bimonthly')).toBeGreaterThanOrEqual(2);
    expect(counts('quarterly')).toBeGreaterThanOrEqual(3);
    expect(counts('monthly')).toBeGreaterThanOrEqual(3);
    // a Product KPI without its own cadence starts with Product's (quarterly); Tech's start monthly
    const defaults = KPI_PLANS.filter((p) => p.checkin === undefined);
    expect(defaults.some((p) => p.person.startsWith('product.'))).toBe(true);
    expect(defaults.some((p) => p.person.startsWith('tech.'))).toBe(true);
  });

  it("fills the inboxes: a handful for each of the managers and members, read, unread and done, never after the as-of day, with ids and counts only", async () => {
    const all = await rows<{ person_id: string; kind: string; dedupe_key: string; params_json: string; due_on: string | null; read_at: string | null; done_at: string | null; created_at: string; subject_id: string | null }>(
      `SELECT person_id, kind, dedupe_key, params_json, due_on, read_at, done_at, created_at, subject_id FROM pilot_notification`,
    );
    expect(all).toHaveLength(NOTIFICATION_PLANS.length);
    const unread = all.filter((n) => n.read_at === null && n.done_at === null);
    expect(unread.length).toBeGreaterThanOrEqual(4);
    expect(all.filter((n) => n.read_at !== null && n.done_at === null).length).toBeGreaterThanOrEqual(2);
    expect(all.filter((n) => n.done_at !== null).length).toBeGreaterThanOrEqual(3);
    for (const managerKey of ['tech.manager.a', 'product.manager.a']) expect(all.filter((n) => n.person_id === seed.org.id(managerKey)).length, managerKey).toBeGreaterThanOrEqual(2);
    for (const n of all) {
      for (const at of [n.created_at, n.read_at, n.done_at]) if (at !== null) expect(at <= `${seed.asOf}T23:59:59.999Z`, `${n.dedupe_key} ${at}`).toBe(true);
      expect(JSON.parse(n.params_json), n.dedupe_key).toEqual(expect.not.objectContaining({ note: expect.anything() }));
      for (const value of Object.values(JSON.parse(n.params_json) as Record<string, unknown>)) expect(['number', 'string'], n.dedupe_key).toContain(typeof value);
      expect(n.dedupe_key.startsWith(n.kind === 'self_feedback_asked' ? 'sf_asked:' : n.kind.startsWith('rating') ? 'rating_' : 'checkin_'), n.dedupe_key).toBe(true);
      expect(n.due_on === null, n.dedupe_key).toBe(n.kind === 'self_feedback_asked');
    }
    // the self feedback items point at the demo's own self feedback rows
    const asked = all.filter((n) => n.kind === 'self_feedback_asked');
    expect(asked).toHaveLength(2);
    for (const n of asked) expect(await rows('SELECT 1 FROM pilot_self_feedback WHERE id = ?1 AND person_id = ?2', n.subject_id, n.person_id)).toHaveLength(1);
    expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('has the self feedback the demo shows: an open request, one replied to, one waiting for a reply', async () => {
    const open = await rows<{ person_id: string; requested_by: string }>(`SELECT person_id, requested_by FROM pilot_self_feedback WHERE state = 'requested'`);
    expect(open).toEqual([{ person_id: seed.org.id('tech.engineer.07'), requested_by: seed.org.id('tech.manager.a') }]);
    const replied = await rows<{ person_id: string; replied_by: string }>(`SELECT person_id, replied_by FROM pilot_self_feedback WHERE reply_ct IS NOT NULL`);
    expect(replied).toEqual([{ person_id: seed.org.id('product.member.01'), replied_by: seed.org.id('product.manager.a') }]);
    const waiting = await rows<{ person_id: string }>(`SELECT person_id FROM pilot_self_feedback WHERE state = 'submitted' AND reply_ct IS NULL`);
    expect(waiting).toHaveLength(1);
  });

  it('seals every free text and holds no plain text of it', async () => {
    const texts = (
      await Promise.all(
        [
          'SELECT description_ct AS t FROM pilot_kpi WHERE description_ct IS NOT NULL',
          'SELECT self_ct AS t FROM pilot_kpi_month',
          'SELECT comment_ct AS t FROM pilot_kpi_rating WHERE comment_ct IS NOT NULL',
          'SELECT request_note_ct AS t FROM pilot_self_feedback WHERE request_note_ct IS NOT NULL',
          'SELECT answers_ct AS t FROM pilot_self_feedback WHERE answers_ct IS NOT NULL',
          'SELECT reply_ct AS t FROM pilot_self_feedback WHERE reply_ct IS NOT NULL',
        ].map((sql) => rows<{ t: string }>(sql)),
      )
    ).flat();
    expect(texts.length).toBeGreaterThan(50);
    for (const { t } of texts) expect(t.startsWith('v1.')).toBe(true);
    // the statements carry ciphertext only: a title is plain (as goal titles are), a description, note, comment or answer never is
    for (const plain of ['follow without asking', 'Alert ownership was unclear', 'Slower than planned', 'design notes idea: let us try', 'before our next one to one']) {
      expect(pilot.filter((statement) => statement.includes(plain)), plain).toEqual([]);
    }
  });

  it('writes nothing on a second run, and its rows are all in the content tier', async () => {
    const tables = ['pilot_kpi', 'pilot_kpi_month', 'pilot_kpi_rating', 'pilot_self_feedback', 'pilot_notification', 'org_unit', 'org_unit_head', 'person_org_unit', 'pilot_position', 'pilot_position_assignment', 'pilot_org_override'];
    const counts = async () => Promise.all(tables.map(count));
    const before = await counts();
    await applyStatements(env.DB, pilot);
    expect(await counts()).toEqual(before);
    expect(writePilot(seed.org).ops.every((op) => op.tier === 'content')).toBe(true);
  });

  it('clears the inbox when it reseeds: a stale item goes, the demo\'s own come back', async () => {
    await env.DB.prepare(
      `INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, created_at, updated_at) VALUES ('stale-item', ?1, 'self_feedback_asked', 'sf_asked:stale', ?2, ?2)`,
    )
      .bind(seed.org.id('tech.engineer.01'), `${seed.asOf}T04:00:00.000Z`)
      .run();
    await applyStatements(env.DB, pilot);
    expect(await rows(`SELECT 1 FROM pilot_notification WHERE id = 'stale-item'`)).toEqual([]);
    expect(await count('pilot_notification')).toBe(NOTIFICATION_PLANS.length);
  });

  it('keeps the base seed as it was: nothing of the pilot in it', () => {
    expect(seed.ops.some((op) => op.table.startsWith('pilot_'))).toBe(false);
  });
});

describe("the org tree's demo", () => {
  const tree = async (dept: 'tech' | 'product' | 'marketing') =>
    call<PilotOrgTreeResponse>(pilotOrgEndpoints, 'API-390', await ctxFor(seed.org.id('people.hr.admin.a'), { now: `${seed.asOf}T04:30:00.000Z` as never }), {
      query: { departmentId: seed.org.deptId[dept] },
    });

  it.each(['tech', 'product', 'marketing'] as const)('gives %s pods with heads and members, positions held by some, one flagged member and one override', async (dept) => {
    const t = await tree(dept);
    // Tech and Product two new pods each; Marketing keeps the base seed's three, now with heads
    expect(t.pods).toHaveLength(dept === 'marketing' ? 3 : 2);
    for (const pod of t.pods) {
      expect(pod.head, pod.name).not.toBeNull();
      expect(t.members.filter((m) => m.podId === pod.id).length, pod.name).toBeGreaterThan(1);
    }
    expect(t.positions.length).toBeGreaterThanOrEqual(3);
    expect(t.positions.length).toBeLessThanOrEqual(4);
    expect(t.members.filter((m) => m.position !== null).length).toBeGreaterThan(2);
    // every pod member reports to the pod's head (or is the head), except the one flagged
    const heads = new Map(t.pods.map((pod) => [pod.id, pod.head?.id]));
    const off = t.members.filter((m) => m.podId !== null && m.personId !== heads.get(m.podId) && m.managerId !== heads.get(m.podId));
    const flagged = ORG_MISMATCHES.find((m) => m.dept === dept);
    expect(off.map((m) => m.personId)).toEqual([seed.org.id(flagged?.person ?? '')]);
    expect(t.members.filter((m) => m.podHeadMismatch).map((m) => m.personId)).toEqual(off.map((m) => m.personId));
    // the one override: that person's manager, set by hand, with Keka's value (the pod head's address) for Reset to Keka
    const overridden = t.members.filter((m) => m.overrides.length > 0);
    expect(overridden.map((m) => m.personId)).toEqual(off.map((m) => m.personId));
    expect(overridden[0]?.overrides).toEqual([expect.objectContaining({ field: 'manager', setByName: 'HR Admin A', kekaValue: `${flagged?.kekaManager}@synthetic.example` })]);
  });

  it("ties each position holder in a pod to that pod, and nobody else to one", async () => {
    const off = await rows(
      `SELECT pa.person_id FROM pilot_position_assignment pa
         LEFT JOIN person_org_unit po ON po.person_id = pa.person_id AND po.kind = 'pod' AND po.valid_to IS NULL
        WHERE pa.org_unit_id IS NOT po.org_unit_id`,
    );
    expect(off).toEqual([]);
    expect((await rows(`SELECT 1 FROM pilot_position_assignment WHERE org_unit_id IS NOT NULL`)).length).toBeGreaterThan(10);
  });

  it('names only synthetic people and moves no reporting line', () => {
    const keys = [...ORG_PODS.flatMap((p) => [p.head, ...p.members]), ...ORG_MISMATCHES.flatMap((m) => [m.person, m.kekaManager]), ...ORG_POSITIONS.flatMap((p) => p.holders)];
    for (const key of keys) expect(seed.org.get(key).spec.key).toBe(key);
    const ops = writePilot(seed.org).ops;
    expect(ops.some((op) => op.table === 'reporting_line' || op.table === 'org_ancestor')).toBe(false);
  });
});

describe('what the pilot reads back', () => {
  const now = () => `${seed.asOf}T04:30:00.000Z` as never;

  it("shows Tech Engineer 07 their KPIs, this month's and last month's, and no number", async () => {
    const ctx = await ctxFor(seed.org.id('tech.engineer.07'), { now: now(), content: true });
    const view = await call<PilotKpiView>(kpisEndpoints, 'API-370', ctx);
    expect(view.assigned.map((k) => k.title)).toContain('Ship the payments retry service with on-call runbook');
    expect(view.assigned).toHaveLength(3);
    expect(view.own).toHaveLength(2);
    expect(view.assigned.flatMap((k) => k.notes).length).toBeGreaterThan(5);
  });

  it('shows Tech Manager A a team with ratings to give, and the open self feedback request', async () => {
    const ctx = await ctxFor(seed.org.id('tech.manager.a'), { now: now(), content: true });
    const team = await call<PilotTeam>(kpisEndpoints, 'API-377', ctx);
    const engineer = team.people.find((p) => p.person.id === seed.org.id('tech.engineer.07'));
    expect(engineer?.activeKpis).toBe(5);
    expect(engineer?.toRate).toBeGreaterThan(0);
    expect(engineer?.selfFeedbackOpen).toBe(1);
    expect(team.people.length).toBeGreaterThanOrEqual(5);
  });

  it("shows each persona the demo inbox through API-405 and the bell's count through API-406, and nobody another's items", async () => {
    for (const key of [...new Set(NOTIFICATION_PLANS.map((p) => p.person))]) {
      const ctx = await ctxFor(seed.org.id(key), { now: now() });
      const list = await call<PilotNotificationList>(notifyEndpoints, 'API-405', ctx, { query: { show: 'all' } });
      expect(list.items, key).toHaveLength(NOTIFICATION_PLANS.filter((p) => p.person === key).length);
      expect((await call<PilotNotificationCount>(notifyEndpoints, 'API-406', ctx)).unread, key).toBe(list.unread);
      expect(list.unread, key).toBe(list.items.filter((i) => i.readAt === null && !i.done).length);
    }
    const manager = await call<PilotNotificationList>(notifyEndpoints, 'API-405', await ctxFor(seed.org.id('tech.manager.a'), { now: now() }));
    expect(manager.items.map((i) => [i.kind, i.href])).toEqual([['rating_due', '/team']]); // the unread view: the rating still to do
  });

  it('shows the engineer their open request and Product Member 01 their replied one', async () => {
    const engineer = await call<PilotSelfFeedbackMine>(selfFeedbackEndpoints, 'API-380', await ctxFor(seed.org.id('tech.engineer.07'), { now: now(), content: true }));
    expect(engineer.open?.requestedBy?.displayName).toBe('Tech Manager A');
    expect(engineer.open?.requestNote).toBeTruthy();
    const member = await call<PilotSelfFeedbackMine>(selfFeedbackEndpoints, 'API-380', await ctxFor(seed.org.id('product.member.01'), { now: now(), content: true }));
    expect(member.items).toHaveLength(1);
    expect(member.items[0]?.reply?.by.displayName).toBe('Product Manager A');
  });

  it('gives Product its own four questions and Tech the company set, and the stored answers keep the questions they were given to (decision P10)', async () => {
    const asked = async (key: string) => (await call<PilotSelfFeedbackMine>(selfFeedbackEndpoints, 'API-380', await ctxFor(seed.org.id(key), { now: now(), content: true })));
    const member = await asked('product.member.01');
    expect(member.questions.map((q) => q.text)).toEqual(PRODUCT_QUESTIONS);
    expect(member.items[0]?.answers?.map((a) => a.question)).toEqual(PRODUCT_QUESTIONS);
    expect(member.items[0]?.answers?.every((a) => a.answer.length > 10)).toBe(true);
    const engineer = await asked('tech.engineer.07');
    expect(engineer.questions.map((q) => q.text)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
    const other = await asked('tech.engineer.03');
    expect(other.items[0]?.answers?.map((a) => a.questionId)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.id));
    const own = await rows<{ department_id: string; position: number }>(`SELECT department_id, position FROM pilot_sf_question WHERE department_id IS NOT NULL AND archived = 0 ORDER BY position`);
    expect(own).toEqual([1, 2, 3, 4].map((position) => ({ department_id: seed.org.deptId.product, position })));
  });
});

describe('the demo reminders are true of the demo data (F1)', () => {
  const day = () => seed.asOf;
  const now = () => `${seed.asOf}T04:30:00.000Z` as never;
  const open = async () =>
    rows<{ person_id: string; kind: string; dedupe_key: string; params_json: string }>(
      `SELECT person_id, kind, dedupe_key, params_json FROM pilot_notification WHERE done_at IS NULL AND kind != 'self_feedback_asked' ORDER BY dedupe_key`,
    );

  it('settles none of the open seeded reminders and makes none, on the seed day', async () => {
    const before = await open();
    expect(before.length).toBeGreaterThanOrEqual(4);
    expect(await settleAll(env.DB, day() as never, now())).toBe(0);
    expect(await runReminders(env.DB, day() as never, now())).toBe(0);
    expect(await open()).toEqual(before);
    expect(await count('pilot_notification')).toBe(NOTIFICATION_PLANS.length);
  });

  it("also holds on a later working day, as in the owner's check on 21 December: a run settles none of them and makes none", async () => {
    const before = await open();
    expect(await settleAll(env.DB, '2026-12-21' as never, '2026-12-21T04:30:00.000Z' as never)).toBe(0);
    expect(await runReminders(env.DB, '2026-12-21' as never, '2026-12-21T04:30:00.000Z' as never)).toBe(0);
    expect(await open()).toEqual(before);
  });

  it('gives each open rating reminder exactly as many unrated KPIs as it says, for its period', async () => {
    const items = (await open()).filter((n) => n.kind.startsWith('rating'));
    expect(items.length).toBeGreaterThanOrEqual(2);
    for (const item of items) {
      const params = JSON.parse(item.params_json) as { count: number; periodId: string };
      const unrated = await one<{ n: number }>(
        `SELECT count(*) AS n FROM pilot_kpi k
           JOIN reporting_line rl ON rl.person_id = k.person_id AND rl.kind = 'primary' AND rl.valid_to IS NULL AND rl.manager_person_id = ?1
          WHERE k.state = 'active' AND k.period = 'monthly'
            AND NOT EXISTS (SELECT 1 FROM pilot_kpi_rating r WHERE r.kpi_id = k.id AND r.period_id = ?2)`,
        item.person_id,
        params.periodId,
      );
      expect(unrated.n, item.dedupe_key).toBe(params.count);
    }
  });

  it("agrees with My team: each person's unwritten check-ins are the count of their open check-in reminder, and nobody else has any", async () => {
    const items = (await open()).filter((n) => n.kind.startsWith('checkin'));
    expect(items.length).toBeGreaterThanOrEqual(3);
    const said = new Map(items.map((n) => [n.person_id, (JSON.parse(n.params_json) as { count: number }).count]));
    for (const managerKey of ['tech.manager.a', 'product.manager.a']) {
      const team = await call<PilotTeam>(kpisEndpoints, 'API-377', await ctxFor(seed.org.id(managerKey), { now: now(), content: true }));
      expect(team.people.length, managerKey).toBeGreaterThan(0);
      for (const row of team.people) expect(row.checkinsDue - row.checkinsWritten, `${managerKey} ${row.person.displayName}`).toBe(said.get(row.person.id) ?? 0);
    }
  });

  it("leaves Tech Engineer 07's assigned KPIs with their whole history, and Product Member 01 with no reminder to answer to", async () => {
    const months = await rows<{ n: number }>(
      `SELECT count(*) AS n FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id WHERE k.person_id = ?1 AND k.origin = 'assigned' GROUP BY k.id`,
      seed.org.id('tech.engineer.07'),
    );
    expect(months.map((m) => m.n).sort()).toEqual([2, 3, 3]);
    expect((await open()).some((n) => n.person_id === seed.org.id('product.member.01'))).toBe(false);
  });
});

describe('R6: a reload on a database the app has changed', () => {
  it('does not bring back an override Reset to Keka deleted, nor a position an admin changed', async () => {
    const mismatch = ORG_MISMATCHES[0];
    const holder = ORG_POSITIONS[0];
    if (mismatch === undefined || holder === undefined) throw new Error('no demo to change');
    const person = seed.org.id(mismatch.person);
    const overrideRow = () => rows(`SELECT 1 FROM pilot_org_override WHERE person_id = ? AND field = 'manager'`, person);
    expect(await overrideRow()).toHaveLength(1);
    // Reset to Keka: the row goes and the person now reports to Keka's manager
    await env.DB.prepare(`DELETE FROM pilot_org_override WHERE person_id = ? AND field = 'manager'`).bind(person).run();
    await env.DB.prepare(`UPDATE reporting_line SET valid_to = ? WHERE person_id = ? AND kind = 'primary' AND valid_to IS NULL AND voided_at IS NULL`).bind(seed.asOf, person).run();
    await env.DB.prepare(
      `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at) VALUES ('keka-line', ?, ?, 'primary', ?, NULL, 'succession', ?)`,
    )
      .bind(person, seed.org.id(mismatch.kekaManager), seed.asOf, `${seed.asOf}T04:30:00.000Z`)
      .run();

    // an admin gives a seeded holder another position in the department (a new assignment row, so the seed's id is free)
    const holderKey = holder.holders[0] ?? '';
    const holderId = seed.org.id(holderKey);
    const dept = seed.org.deptId[holder.dept];
    const other = await one<{ id: string }>(`SELECT id FROM pilot_position WHERE department_id = ? AND name <> ? LIMIT 1`, dept, holder.name);
    await env.DB.prepare(`DELETE FROM pilot_position_assignment WHERE person_id = ? AND department_id = ?`).bind(holderId, dept).run();
    const at = `${seed.asOf}T04:30:00.000Z`;
    await env.DB.prepare(
      `INSERT INTO pilot_position_assignment (id, person_id, department_id, org_unit_id, position_id, source, is_override, created_at, updated_at) VALUES ('by-hand', ?, ?, NULL, ?, 'app', 1, ?, ?)`,
    )
      .bind(holderId, dept, other.id, at, at)
      .run();

    await applyStatements(env.DB, pilot); // the deploy tagged [seed pilot] alone
    expect(await overrideRow()).toEqual([]);
    expect(await rows(`SELECT position_id FROM pilot_position_assignment WHERE person_id = ? AND department_id = ?`, holderId, dept)).toEqual([{ position_id: other.id }]);
  });

  it("does not add Product's seeded questions next to a set an admin gave it (API-389 own), nor after a switch back", async () => {
    const product = seed.org.deptId.product;
    const active = async () => (await rows<{ n: number }>(`SELECT count(*) AS n FROM pilot_sf_question WHERE department_id = ? AND archived = 0`, product))[0]?.n;
    // a database the seed never ran on for Product, where an admin copied the company set (random ids, positions 1 to 3)
    await env.DB.prepare(`DELETE FROM pilot_sf_question WHERE department_id = ?`).bind(product).run();
    const at = `${seed.asOf}T04:30:00.000Z`;
    for (const n of [1, 2, 3]) {
      await env.DB.prepare(
        `INSERT INTO pilot_sf_question (id, department_id, text, position, archived, created_by, updated_by, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
        .bind(`by-hand-${n}`, product, `Own question ${n}?`, n, seed.org.id('people.hr.admin.a'), seed.org.id('people.hr.admin.a'), at, at)
        .run();
    }
    expect(await active()).toBe(3);
    await applyStatements(env.DB, pilot);
    expect(await active()).toBe(3);
    // the admin switches back to the company set: still none of the seeded rows
    await env.DB.prepare(`UPDATE pilot_sf_question SET archived = 1, version = version + 1 WHERE department_id = ?`).bind(product).run();
    await applyStatements(env.DB, pilot);
    expect(await active()).toBe(0);
  });
});
