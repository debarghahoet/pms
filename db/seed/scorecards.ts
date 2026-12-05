// The pods' weekly scorecards (08 §5.6; D8, D10; WI-LL-07), all plain: no column here holds content. Each opened
// week has its cycle parameters, each member's targets, the pod manager's actuals (`source = 'entry'`; Pod B's
// third-latest week from a sheet upload), the score from the scoring engine and the weekly outcome. Closed weeks
// are finalised, with a few person-weeks left open for missing actuals (BR-45); the open week is being entered.
// Pod managers have no KPIs until D7 and D8 (`kpis: null`), so they get no weekly review here.
import type { ProgrammeDefinition as Programme } from '@pms/contracts/config';
import { type Fraction, fromMilli, integer, weeklyScore, type WeeklyScore } from '@pms/scoring';
import { writeAssignment } from './assignments.ts';
import type { Participant, SeedCycle } from './cycles.ts';
import { rng, seedId } from './ids.ts';
import { type Org, programmeId } from './org.ts';
import { sha256Hex } from './people-files.ts';
import { isoDate, ist, parseIsoDate } from './time.ts';
import type { SeedWriter } from './writer.ts';

/** The cycle parameters (CFG-177) in milli-units *(proposal: the values)*. */
const PARAMETERS = { winner_roas_cutoff: 2_500, winner_min_spend: 5_000_000, eligibility_min_spend: 10_000_000 } as const;
/** Each profile's weekly targets in milli-units *(proposal: the values)*. */
const TARGETS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  media_buyer: { ad_spend: 150_000_000, roas: 3_000 },
  ad_creator: { ads_produced: 10_000, winner_ads: 3_000 },
};
const WORK_ETHICS_DEFAULT = 3; // the work_ethics scale's default (CFG-028); unchanged, so no reason is needed (BR-47)

interface Actuals {
  readonly json: Record<string, unknown>;
  readonly values: Record<string, Fraction>;
  readonly ads?: { spend: Fraction; revenue: Fraction }[];
}

function actualsFor(profile: string, key: string): Actuals {
  const r = rng(`actuals|${key}`);
  if (profile === 'media_buyer') {
    const spend = r.int(105_000, 195_000) * 1000;
    const revenue = Math.round((spend * r.int(200, 420)) / 100);
    return { json: { ad_spend_milli: spend, revenue_milli: revenue }, values: { ad_spend: fromMilli(spend), revenue: fromMilli(revenue) } };
  }
  const produced = r.int(6, 14);
  const ads = Array.from({ length: produced }, () => {
    const spend = r.int(2_000, 20_000) * 1000;
    return [spend, Math.round((spend * r.int(50, 500)) / 100)] as const;
  });
  return {
    json: { ads_produced: produced, ads },
    values: { ads_produced: integer(produced) },
    ads: ads.map(([s, v]) => ({ spend: fromMilli(s), revenue: fromMilli(v) })),
  };
}

const n = (x: bigint) => Number(x);

/** Writes every opened weekly cycle's scorecard data. */
export async function writeScorecards(w: SeedWriter, org: Org, cycles: readonly SeedCycle[], def: Programme): Promise<void> {
  const scorecard = def.components.find((c) => c.type === 'kpi_scorecard');
  if (scorecard?.type !== 'kpi_scorecard') throw new Error('seed: no kpi_scorecard');
  const weekly = cycles.filter((c) => c.family === 'weekly' && c.state !== 'scheduled');
  const now = ist(org.asOf, 9, 0);
  const owner = org.id('marketing.head');
  const uploadWeek = weekly.at(-3);

  for (const cycle of weekly) {
    const component = cycle.components[0];
    const entry = cycle.windows.get('actuals_import');
    const ethics = cycle.windows.get('work_ethics');
    if (!component || !entry || !ethics || !cycle.openedAt) continue;
    const weekOn = isoDate(cycle.period.start);
    const setAt = ist(cycle.period.start, 10, 0); // set by the programme owner while the week runs
    for (const [key, value] of Object.entries(PARAMETERS)) {
      w.insert('cycle_parameter', { cycle_id: cycle.id, key, seq: 1, value_milli: value, set_by_person_id: owner, set_at: setAt });
    }
    const parameters = Object.fromEntries(Object.entries(PARAMETERS).map(([k, v]) => [k, fromMilli(v)]));

    // Pod B's week from an optional sheet upload by its pod manager (CFG-171)
    let uploadBatch: string | null = null;
    if (cycle === uploadWeek) {
      const members = cycle.participants.filter((p) => p.person.spec.pod === 'b' && TARGETS[p.profile ?? '']);
      const sheet = members.map((p) => `${p.person.spec.number},${JSON.stringify(actualsFor(p.profile ?? '', `${cycle.id}|${p.person.spec.key}`).json)}`).join('\n');
      uploadBatch = seedId('import_batch', 'kpi_actuals', cycle.periodKey, 'b');
      const at = ist(entry.openDay, 12, 0);
      w.insert('import_batch', {
        id: uploadBatch,
        kind: 'kpi_actuals',
        scope_key: `perf-marketing-weekly:${cycle.periodKey}:pod-b`,
        programme_id: programmeId('perf-marketing-weekly'),
        cycle_id: cycle.id,
        week_on: weekOn,
        uploader_person_id: org.id('pod.manager.b'),
        file_sha256: await sha256Hex(sheet),
        file_name_hash: await sha256Hex(`pod-b-${cycle.periodKey}.csv`),
        row_count: members.length,
        unit_count: members.length,
        chunks_expected: 1,
        chunks_received: 1,
        state: 'committed',
        committed_at: at,
        source_retain_until: isoDate(entry.openDay + 365),
        created_at: at,
        updated_at: at,
        version: 3,
      });
    }

    for (const p of cycle.participants) {
      const targets = TARGETS[p.profile ?? ''];
      if (!targets || p.eligibility !== 'eligible') continue;
      writeWeek(w, org, cycle, p, targets, parameters, { scorecard, def, now, weekOn, uploadBatch });
    }
  }
}

interface WeekContext {
  readonly scorecard: Extract<Programme['components'][number], { type: 'kpi_scorecard' }>;
  readonly def: Programme;
  readonly now: string;
  readonly weekOn: string;
  readonly uploadBatch: string | null;
}

function writeWeek(w: SeedWriter, org: Org, cycle: SeedCycle, p: Participant, targets: Readonly<Record<string, number>>, parameters: Record<string, Fraction>, ctx: WeekContext): void {
  const s = p.person.spec;
  const component = cycle.components[0];
  const entry = cycle.windows.get('actuals_import');
  const ethics = cycle.windows.get('work_ethics');
  if (!component || !entry || !ethics) return;
  const r = rng(`week|${cycle.id}|${s.key}`);
  const reviewer = org.id(p.reviewer);
  const targetAt = ist(cycle.period.start, 11, 0);
  for (const [metric, value] of Object.entries(targets)) {
    w.insert('target', { cycle_id: cycle.id, subject_person_id: p.person.id, metric_key: metric, value_milli: value, source: 'manager', set_by_person_id: reviewer, created_at: targetAt, updated_at: targetAt });
  }

  // The subject's notice inside the week's windows waives it (§5.1)
  const notice = p.person.onNoticeSince;
  if (notice && notice >= isoDate(cycle.openDay) && notice <= isoDate(ethics.closeDay) && notice < isoDate(org.asOf)) {
    const waived = { at: ist(parseIsoDate(notice), 10, 0), reason: 'on_notice' } as const;
    writeAssignment(w, org, { cycle, component, participant: p, state: 'waived', accountable: p.reviewer, waived, tier: 'plain' });
    return;
  }

  // Actuals: entered on the window's first day; Pod C hasn't started the open week; a few closed weeks lack them
  const closed = cycle.state === 'closed';
  const upload = ctx.uploadBatch !== null && s.pod === 'b';
  const enteredAt = ist(entry.openDay, s.pod === 'a' ? 11 : 15, r.int(0, 59));
  const entered = upload || (enteredAt < ctx.now && (closed ? !r.chance(0.06) : s.pod === 'a' || (s.pod === 'b' && r.chance(0.5))));
  const actuals = actualsFor(p.profile ?? '', `${cycle.id}|${s.key}`);
  if (entered) {
    w.insert('metric_actual', {
      subject_person_id: p.person.id,
      week_on: ctx.weekOn,
      seq: 1,
      cycle_id: cycle.id,
      programme_id: programmeId('perf-marketing-weekly'),
      import_batch_id: upload ? ctx.uploadBatch : null,
      source: upload ? 'upload' : 'entry',
      entered_by_person_id: reviewer,
      values_json: JSON.stringify(actuals.json),
      created_at: upload ? ist(entry.openDay, 12, 0) : enteredAt,
    });
  }
  const result: WeeklyScore = weeklyScore({ component: ctx.scorecard, scales: ctx.def.scales }, p.profile ?? '', {
    actuals: entered ? { values: actuals.values, ads: actuals.ads } : { values: {} },
    targets: Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, fromMilli(v)])),
    parameters,
    workEthics: WORK_ETHICS_DEFAULT,
  });
  const computedAt = entered ? (upload ? ist(entry.openDay, 12, 0) : enteredAt) : null;
  const points: Record<string, unknown> = {};
  for (const k of result.kpis) {
    points[k.metric] = k.source === 'metric' ? { achNum: n(k.achievement.num), achDen: n(k.achievement.den), point: k.point } : { point: k.point };
  }
  const score = result.state === 'computed' ? result.score : null;
  w.insert('score', {
    subject_person_id: p.person.id,
    week_on: ctx.weekOn,
    cycle_id: cycle.id,
    profile_key: p.profile ?? '',
    actual_seq: entered ? 1 : null,
    inputs_json: JSON.stringify({ parameters: Object.fromEntries(Object.keys(PARAMETERS).map((k) => [k, 1])) }),
    points_json: JSON.stringify(points),
    state: result.state,
    num: score ? n(score.num) : null,
    den: score ? n(score.den) : null,
    real: score ? n(score.num) / n(score.den) : null,
    computed_at: computedAt,
  });

  // The weekly review: finalised in closed weeks with a score, left open without one (CFG-181), started in the open week
  const finalised = closed && score !== null;
  const finalisedAt = ist(ethics.dueDay, 17, r.int(0, 30));
  const assignment = writeAssignment(w, org, {
    cycle,
    component,
    participant: p,
    state: finalised ? 'submitted' : closed ? 'missed' : entered ? 'in_progress' : 'pending',
    accountable: p.reviewer,
    ...(entered && computedAt ? { startedAt: computedAt } : {}),
    ...(finalised ? { submittedAt: finalisedAt } : {}),
    tier: 'plain',
  });
  const outcome = seedId('outcome', cycle.id, 'weekly_score', s.key);
  w.insert('outcome', {
    id: outcome,
    kind: 'weekly_score',
    programme_id: programmeId('perf-marketing-weekly'),
    cycle_id: cycle.id,
    assignment_id: assignment,
    subject_person_id: p.person.id,
    reviewer_person_id: reviewer,
    period_from: isoDate(cycle.period.start),
    period_to: isoDate(cycle.period.end),
    moment: 'week',
    state: finalised ? 'finalised' : 'draft',
    current_seq: finalised ? 1 : 0,
    finalised_at: finalised ? finalisedAt : null,
    created_at: cycle.openedAt,
    updated_at: finalised ? finalisedAt : (cycle.openedAt ?? ''),
    version: finalised ? 2 : 1,
  });
  if (finalised && score) {
    w.insert('outcome_version', {
      outcome_id: outcome,
      seq: 1,
      subject_person_id: p.person.id,
      period_to: isoDate(cycle.period.end),
      score_num: n(score.num),
      score_den: n(score.den),
      score_real: n(score.num) / n(score.den),
      work_ethics: WORK_ETHICS_DEFAULT,
      work_ethics_changed: 0,
      submitted_by_person_id: reviewer,
      submitted_at: finalisedAt,
    });
  }
}
