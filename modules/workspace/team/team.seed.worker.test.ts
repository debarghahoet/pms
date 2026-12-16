// My team on the staging seed (the data the manager personas see), at 11:00 IST on 2 December 2026: the demo data fills every card the
// manager's team has, the check-in counts are the ones My tasks would give, and the answers carry no sealed text. The seed is read through the
// database, never through another module's code. The tests share one database.
import { env } from 'cloudflare:test';
import { attentionKinds, moreAttention, needsAttention, type WsHome, type WsOkrList, type WsTeam, type WsTeamPerson } from '@pms/contracts/api';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedTestDatabase } from '../../../db/seed/testkit.ts';
import { call, ctxFor } from '../core/testkit.ts';
import { homeEndpoints } from '../home/endpoints.ts';
import { okrEndpoints } from '../okr/endpoints.ts';
import { teamEndpoints } from './endpoints.ts';

const NOW = '2026-12-02T05:30:00.000Z' as IsoInstant;

const idOf = async (employeeNumber: string): Promise<string> => {
  const row = await env.DB.prepare('SELECT id FROM person WHERE employee_number = ?').bind(employeeNumber).first<{ id: string }>();
  if (row === null) throw new Error(`no person ${employeeNumber}`);
  return row.id;
};

const team = async (personId: string, query: Record<string, string> = {}) => call<WsTeam>(teamEndpoints, 'API-360', await ctxFor(personId, { now: NOW }), { query });
const home = async (personId: string, query: Record<string, string> = {}) => call<WsHome>(homeEndpoints, 'API-330', await ctxFor(personId, { now: NOW }), { query });
const person = async (viewer: string, subject: string, query: Record<string, string> = {}) =>
  call<WsTeamPerson>(teamEndpoints, 'API-361', await ctxFor(viewer, { now: NOW }), { params: { id: subject }, query });

let managerA: string; // Tech Manager A, who manages Tech Engineer 07 and 01 among others
let engineer07: string;
let head: string; // Tech Head, above the managers
let admin: string; // HR Admin A

beforeAll(async () => {
  await seedTestDatabase(env.DB, { asOf: '2026-12-02' });
  managerA = await idOf('SYN-T002');
  engineer07 = await idOf('SYN-T107');
  head = await idOf('SYN-T001');
  admin = await idOf('SYN-H002');
});

describe('the seed gives a manager\'s team every card', () => {
  it('has goals, targets, 1:1s and reviews in the team, with the stale goals, the open review and the progress line', async () => {
    const t = await team(managerA);
    expect(t.people.length).toBeGreaterThanOrEqual(6);
    expect(t.goals.total).toBeGreaterThan(0);
    expect(t.goals.averageProgress).not.toBeNull();
    expect(t.goals.onTrack + t.goals.atRisk + t.goals.offTrack).toBeGreaterThan(0);
    expect(t.targets.total).toBeGreaterThan(0);
    expect(t.targets.averageAchievement).not.toBeNull();
    expect(t.oneOnOnes.held).toBeGreaterThan(0);
    expect(t.reviews).not.toBeNull();
    expect(t.series.values.some((v) => v !== null)).toBe(true);
    expect(t.attention.length).toBeGreaterThan(0);
    expect(t.people.some((m) => m.reviewStage !== null)).toBe(true);
    expect(t.people.some((m) => m.lastCheckinOn !== null)).toBe(true);
  });

  it('gives a report a full page: goals, targets, meetings with the manager, a check-in and a grade', async () => {
    const p = await person(managerA, engineer07);
    expect(p.person.displayName).toMatch(/Tech Engineer 07/);
    expect(p.goals.items.length).toBeGreaterThan(0);
    expect(p.targets.items.length).toBeGreaterThan(0);
    expect(p.oneOnOnes.meetings.length).toBeGreaterThan(0);
    expect(p.review).not.toBeNull();
    // a grade is shown in the quarter its cycle covers
    const graded = await env.DB.prepare(
      `SELECT c.name, c.period_from, c.period_to FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE r.subject_person_id = ?1 AND r.published_at IS NOT NULL AND r.final_grade IS NOT NULL ORDER BY c.period_from DESC LIMIT 1`,
    )
      .bind(engineer07)
      .first<{ name: string; period_from: string; period_to: string }>();
    expect(graded, 'a published grade').not.toBeNull();
    const month = Number((graded?.period_to ?? '').slice(5, 7));
    const quarter = `${(graded?.period_to ?? '').slice(0, 4)}-Q${Math.ceil(month / 3)}`;
    const then = await person(managerA, engineer07, { period: quarter });
    expect(then.grades.map((g) => g.cycleName)).toContain(graded?.name);
    // a report with a check-in held shows its date (not everyone has one: some were missed)
    const held = (await team(managerA)).people.find((m) => m.lastCheckinOn !== null);
    expect(held).toBeDefined();
    expect((await person(managerA, held?.person.id ?? '')).checkins.lastOn).toBe(held?.lastCheckinOn);
  });

  it('opens the same report for the skip-level and for an admin, and refuses the report asking upward', async () => {
    expect((await person(head, engineer07)).person.id).toBe(engineer07);
    expect((await person(admin, engineer07)).person.id).toBe(engineer07);
    await expect(person(engineer07, managerA)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the check-ins are the ones My tasks lists', () => {
  it('counts, for each report, the check-ins still to hold in an open window that are past their date, and gives the earliest due date', async () => {
    const t = await team(managerA);
    for (const member of t.people) {
      const row = await env.DB.prepare(
        `SELECT COALESCE(SUM(a.due_at < ?1), 0) AS overdue, MIN(a.due_at) AS next_due FROM assignment a JOIN cycle_window w ON w.id = a.window_id
          WHERE a.subject_person_id = ?2 AND a.kind = 'checkin' AND a.state IN ('pending', 'in_progress') AND w.open_at <= ?1 AND ?1 <= a.close_at`,
      )
        .bind(NOW, member.person.id)
        .first<{ overdue: number; next_due: string | null }>();
      expect(member.attention.checkinsOverdue, member.person.displayName).toBe(Number(row?.overdue ?? 0));
      const page = await person(managerA, member.person.id);
      expect(page.checkins.overdue).toBe(member.attention.checkinsOverdue);
      expect(page.checkins.nextDueOn === null, member.person.displayName).toBe(row?.next_due == null);
    }
  });

  it('carries the date of a check-in, never what was said in it', async () => {
    const t = await team(managerA);
    const sealed = await env.DB.prepare(`SELECT COUNT(*) AS n FROM record WHERE kind = 'checkin' AND state = 'submitted'`).first<{ n: number }>();
    expect(Number(sealed?.n ?? 0)).toBeGreaterThan(0);
    const text = JSON.stringify([t, await person(managerA, engineer07)]);
    // the seed's check-in pointers, concerns and acknowledgement words are sealed text: none of it is in an answer
    for (const words of ['release went out without a rollback', 'Two deliverables slipped', 'Thanks, agreed on the actions']) expect(text).not.toContain(words);
  });
});

describe('one attention rule: the drawer, the person page and Home agree', () => {
  it('counts a goal at risk and a target behind pace as attention, on the page and in the drawer, for every report', async () => {
    for (const manager of [managerA, head]) {
      const t = await team(manager);
      for (const member of t.people) {
        const page = await person(manager, member.person.id);
        // the page's own goals and targets say the same as the drawer's counts
        expect(page.attention, member.person.displayName).toEqual(member.attention);
        expect(member.attention.goalsAtRisk, `${member.person.displayName} goals at risk`).toBe(page.goals.items.filter((g) => !g.closed && g.status !== 'on_track').length);
        expect(member.attention.targetsBehind, `${member.person.displayName} targets behind`).toBe(page.targets.items.filter((x) => x.pace === 'behind').length);
        // and what the drawer lists is the rule's answer, never "nothing" for someone the page flags
        if (member.attention.goalsAtRisk > 0 || member.attention.targetsBehind > 0) expect(needsAttention(member.attention)).toBe(true);
      }
    }
  });

  it("lists on Home exactly the reports the team page says need a look, most first, so no one is in one and not the other", async () => {
    for (const manager of [managerA, head]) {
      const t = await team(manager);
      const h = await home(manager);
      const expected = t.people
        .filter((m) => needsAttention(m.attention))
        .sort((a, b) => moreAttention(a.attention, b.attention) || a.person.displayName.localeCompare(b.person.displayName))
        .slice(0, 6);
      expect(h.team?.people.map((p) => p.person.id)).toEqual(expected.map((m) => m.person.id));
      for (const [i, entry] of (h.team?.people ?? []).entries()) expect(entry.attention).toEqual(expected[i]?.attention);
      // nobody Home lists has "nothing needs attention" in the drawer, and nobody the drawer flags is missing while the list has room
      for (const entry of h.team?.people ?? []) expect(attentionKinds(entry.attention).length).toBeGreaterThan(0);
      const flagged = t.people.filter((m) => needsAttention(m.attention));
      if (flagged.length <= 6) expect(h.team?.people.length).toBe(flagged.length);
      // and Home's summary row adds up the same counts, so "Targets behind pace" and the list beside it never disagree
      expect(h.team?.goalsAtRisk).toBe(t.people.reduce((sum, m) => sum + m.attention.goalsAtRisk, 0));
      expect(h.team?.targetsBehind).toBe(t.people.reduce((sum, m) => sum + m.attention.targetsBehind, 0));
    }
  });

  it("flags the report whose page shows a goal at risk and a target behind pace, in the drawer's words and on Home", async () => {
    const t = await team(managerA);
    const flagged = t.people.find((m) => m.attention.goalsAtRisk > 0 && m.attention.targetsBehind > 0);
    expect(flagged, 'a report with both').toBeDefined();
    expect(attentionKinds(flagged?.attention as WsTeam['people'][number]['attention']).map((k) => k.kind)).toEqual(expect.arrayContaining(['goals_at_risk', 'targets_behind']));
    expect((await home(managerA)).team?.people.map((p) => p.person.id)).toContain(flagged?.person.id);
  });
});

describe('one average and one change, wherever goal progress is shown', () => {
  it("reads the same figure and change on Home, Goals and My team for the same goals, for every person who has goals", async () => {
    const goalsMine = async (personId: string) => call<WsOkrList>(okrEndpoints, 'API-200', await ctxFor(personId, { now: NOW }), { query: { view: 'mine' } });
    let compared = 0;
    for (const who of [managerA, engineer07, head, admin, await idOf('SYN-T101'), await idOf('SYN-T102'), await idOf('SYN-T103')]) {
      const h = (await home(who)).goals;
      const g = await goalsMine(who);
      if (h.total === 0) continue;
      compared += 1;
      expect(h.total, 'goals counted').toBe(g.summary.total);
      expect(h.averageProgress, 'average').toBe(g.summary.averageProgress);
      if (g.previous !== null && g.previous.total > 0 && h.progressChange !== null) expect(h.progressChange, 'change').toBe(g.summary.averageProgress - g.previous.averageProgress);
    }
    expect(compared).toBeGreaterThan(3);
    // a person's page and the team's table read the same average of the same goals as Home does for that person
    const page = await person(managerA, engineer07);
    expect(page.goals.averageProgress).toBe((await home(engineer07)).goals.averageProgress);
  });
});

describe('one series, one start: Home\'s "Mine" line and the Goals page\'s weekly line are the same points', () => {
  const goalsMine = async (personId: string, periodKey?: string) =>
    call<WsOkrList>(okrEndpoints, 'API-200', await ctxFor(personId, { now: NOW }), { query: { view: 'mine', ...(periodKey === undefined ? {} : { periodKey }) } });
  /** The first figure of a series with its date, and the last: what "+N pts since D" is made of. */
  const ends = (weeks: readonly string[], values: readonly (number | null)[]) => {
    const at = values.findIndex((v) => v !== null);
    const last = values.length - 1 - [...values].reverse().findIndex((v) => v !== null);
    return at < 0 ? null : { since: weeks[at], from: values[at], to: values[last], change: (values[last] ?? 0) - (values[at] ?? 0) };
  };

  it.each(['2026-Q4', '2026-Q3', '2026-Q2'])('%s: the same weeks, the same values, so the same change since the same date, for every person who has goals', async (quarter) => {
    const people = [managerA, engineer07, head, admin, await idOf('SYN-T101'), await idOf('SYN-T102'), await idOf('SYN-T103'), await idOf('SYN-T104')];
    let compared = 0;
    for (const who of people) {
      const h = (await home(who, { period: quarter })).goals;
      const g = (await goalsMine(who, quarter)).weekly;
      expect(h.series.weeks, `${who} weeks`).toEqual(g.weeks);
      expect(h.series.mine, `${who} values`).toEqual(g.all);
      // and no week is from before the quarter, so neither screen starts on a day of the quarter before
      const first = h.series.weeks[0];
      if (first !== undefined) expect(first >= `${quarter.slice(0, 4)}-${String((Number(quarter.slice(6)) - 1) * 3 + 1).padStart(2, '0')}-01`, `${who} first week ${first}`).toBe(true);
      if (ends(h.series.weeks, h.series.mine) !== null) compared += 1;
      expect(ends(h.series.weeks, h.series.mine)).toEqual(ends(g.weeks, g.all));
    }
    expect(compared, 'people with a line to compare').toBeGreaterThan(2);
  });

  it('gives My team\'s chart the same weeks as the manager\'s own Home chart in the same quarter', async () => {
    for (const quarter of ['2026-Q4', '2026-Q3']) {
      const h = (await home(managerA, { period: quarter })).goals.series;
      const t = await team(managerA, { period: quarter });
      expect(t.series.weeks, quarter).toEqual(h.weeks);
      expect(t.series.values, quarter).toEqual(h.compare?.values);
    }
  });
});

describe('the last check-in is the last one inside the quarter', () => {
  const lastIn = async (personId: string, from: string, to: string) =>
    (
      await env.DB.prepare(`SELECT MAX(record_on) AS last_on FROM record WHERE kind = 'checkin' AND state = 'submitted' AND subject_person_id = ?1 AND record_on BETWEEN ?2 AND ?3`)
        .bind(personId, from, to)
        .first<{ last_on: string | null }>()
    )?.last_on ?? null;

  it('shows, for the running quarter, the latest check-in dated inside it, for everyone who held one', async () => {
    const t = await team(managerA);
    const shown = t.people.filter((m) => m.lastCheckinOn !== null);
    expect(shown.length, 'someone has a check-in this quarter').toBeGreaterThan(0);
    for (const m of shown) expect(m.lastCheckinOn, m.person.displayName).toBe(await lastIn(m.person.id, '2026-10-01', '2026-12-31'));
  });

  it('shows a check-in of an earlier quarter on that quarter\'s page, and none on the running one\'s (a record is copied back into August for one person)', async () => {
    const who = (await team(managerA)).people.find((m) => m.lastCheckinOn !== null);
    expect(who).toBeDefined();
    const id = who?.person.id ?? '';
    const source = await env.DB.prepare(`SELECT id FROM record WHERE kind = 'checkin' AND state = 'submitted' AND subject_person_id = ?1 LIMIT 1`).bind(id).first<{ id: string }>();
    const copy = `00000000-0000-4000-8000-00000000c0de`;
    // the same record, made again with its own id and an August date (the assignment link is left empty: it belongs to the first)
    const columns = (await env.DB.prepare(`PRAGMA table_info(record)`).all<{ name: string }>()).results.map((c) => c.name);
    const list = columns.map((c) => (c === 'id' ? '?1' : c === 'record_on' ? "'2026-08-12'" : c === 'assignment_id' ? 'NULL' : c)).join(', ');
    await env.DB.prepare(`INSERT INTO record (${columns.join(', ')}) SELECT ${list} FROM record WHERE id = ?2`).bind(copy, source?.id ?? '').run();
    try {
      const q3 = await team(managerA, { period: '2026-Q3' });
      expect(q3.people.find((m) => m.person.id === id)?.lastCheckinOn).toBe('2026-08-12');
      expect((await person(managerA, id, { period: '2026-Q3' })).checkins.lastOn).toBe('2026-08-12');
      expect(await lastIn(id, '2026-07-01', '2026-09-30')).toBe('2026-08-12');
      // the running quarter's page still gives its own latest date
      expect((await team(managerA)).people.find((m) => m.person.id === id)?.lastCheckinOn).toBe(who?.lastCheckinOn);
      // the quarter before it has none
      expect((await team(managerA, { period: '2026-Q2' })).people.find((m) => m.person.id === id)?.lastCheckinOn).toBeNull();
    } finally {
      await env.DB.prepare(`DELETE FROM record WHERE id = ?1`).bind(copy).run();
    }
  });
});

describe('no date of another quarter on a quarter\'s pages (the attention list is the one exception: it is today\'s)', () => {
  const inside = (date: string | null, from: string, to: string): boolean => date === null || (date >= from && date <= to);

  it.each([
    ['2025-Q1', '2025-01-01', '2025-03-31'],
    ['2026-Q3', '2026-07-01', '2026-09-30'],
    ['2027-Q2', '2027-04-01', '2027-06-30'],
    ['2026-Q4', '2026-10-01', '2026-12-31'],
  ])('%s: the last 1:1, the next one, the last check-in, the meetings and the review cycle are inside it', async (period, from, to) => {
    const now = await team(managerA);
    const t = await team(managerA, { period });
    expect(t.attention).toEqual(now.attention);
    for (const m of t.people) {
      expect(inside(m.lastOneOnOneOn, from, to), `${m.person.displayName} last 1:1 ${m.lastOneOnOneOn}`).toBe(true);
      expect(inside(m.nextOneOnOneOn, from, to), `${m.person.displayName} next 1:1`).toBe(true);
      expect(inside(m.lastCheckinOn, from, to), `${m.person.displayName} last check-in ${m.lastCheckinOn}`).toBe(true);
      const page = await person(managerA, m.person.id, { period });
      expect(page.checkins.lastOn).toBe(m.lastCheckinOn);
      expect(inside(page.checkins.nextDueOn, from, to), `${m.person.displayName} next due ${page.checkins.nextDueOn}`).toBe(true);
      expect(inside(page.oneOnOnes.lastOn, from, to)).toBe(true);
      for (const meeting of page.oneOnOnes.meetings) expect(inside(meeting.scheduledOn, from, to), `${m.person.displayName} meeting ${meeting.scheduledOn}`).toBe(true);
      expect(page.attention).toEqual(m.attention);
    }
    if (period === '2025-Q1' || period === '2027-Q2') {
      expect(t.people.every((m) => m.reviewStage === null && m.lastOneOnOneOn === null && m.lastCheckinOn === null)).toBe(true);
      expect(t.reviews).toBeNull();
    }
  });
});
