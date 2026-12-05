// Validation layers 1–3 (08 §4.10): pure functions over parsed JSON, shared by CI (tools/config-build.ts) and, from
// WI-LL-12, the app's "Load draft" and Company settings save. Layer 2 runs only when layer 1 passes, and layer 3
// only when layer 2 passes, so a broken reference never cascades into business-rule noise.
import type { ZodType } from 'zod';
import { days, decimalUnits, type Window } from './common.ts';
import { COMPANY_SETTINGS_SEED, CompanySettings } from './companySettings.ts';
import { CompanyRatingDefinition } from './ratingDefinition.ts';
import { ProgrammeDefinition } from './programme.ts';
import type { Component } from './component.ts';
import { type BandMapping, WORK_ETHICS_KPI } from './scoring.ts';
import { CONTENT_CEILING, type ContentCeiling } from './visibility.ts';
import { fromZod, issue, type ConfigIssue, type ConfigPath } from './issues.ts';
import { isoDate, parseIsoDate, performanceYear, resolveDateRule, type Period, type PerformanceYear, type ResolvedDay } from './calendar.ts';
import {
  COMPANY_SCALE_POINTS,
  DISTRIBUTION_K_FLOOR,
  FEEDBACK_K_FLOOR,
  FEEDBACK_ROUNDS_PER_YEAR,
  RATING_MOMENT_PERIOD,
  RATING_MOMENTS,
  TALENT_GRID_K_FLOOR,
} from './fixed.ts';

export interface ValidationContext {
  /** The calendar for the sample year and the defaults overrides are measured against. */
  settings: CompanySettings;
  /** 06 §7.1's content ceiling; the policy lane passes its own table (AZ-36). */
  ceiling: ContentCeiling;
  /** The performance year (by its start year) whose periods windows are resolved against (08 §4.10). */
  sampleYear: number;
}

export const DEFAULT_VALIDATION_CONTEXT: ValidationContext = {
  settings: COMPANY_SETTINGS_SEED,
  ceiling: CONTENT_CEILING,
  sampleYear: 2027,
};

export interface Validated<T> {
  value?: T;
  issues: ConfigIssue[];
}

type Programme = ProgrammeDefinition;
type ComponentOf<T extends Component['type']> = Extract<Component, { type: T }>;

function parse<T>(schema: ZodType<T>, json: unknown): Validated<T> {
  const result = schema.safeParse(json);
  return result.success ? { value: result.data, issues: [] } : { issues: fromZod(result.error, json) };
}

function duplicates<K>(keys: readonly K[], pathOf: (i: number) => ConfigPath, what: string, out: ConfigIssue[]): void {
  const seen = new Set<K>();
  keys.forEach((key, i) => {
    if (seen.has(key)) out.push(issue('CFG_DUPLICATE_KEY', pathOf(i), `${what} "${String(key)}" appears more than once`));
    seen.add(key);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Programme definitions
// ---------------------------------------------------------------------------------------------------------------

export function validateProgramme(json: unknown, ctx: ValidationContext = DEFAULT_VALIDATION_CONTEXT): Validated<Programme> {
  const parsed = parse(ProgrammeDefinition, json);
  if (!parsed.value) return parsed;
  const references = checkProgrammeReferences(parsed.value);
  if (references.length > 0) return { issues: references };
  const rules = checkProgrammeRules(parsed.value, ctx);
  return rules.length > 0 ? { issues: rules } : parsed;
}

/** Layer 2: every key a definition refers to resolves, and keys are unique where they are referred to. */
export function checkProgrammeReferences(p: Programme): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  duplicates(p.forms.map((f) => f.key), (i) => ['forms', i, 'key'], 'form', out);
  p.forms.forEach((f, fi) =>
    duplicates(f.questions.map((q) => q.id), (qi) => ['forms', fi, 'questions', qi, 'id'], `question id in form "${f.key}"`, out),
  );
  duplicates(p.scales.map((s) => s.key), (i) => ['scales', i, 'key'], 'scale', out);
  duplicates(p.bands.map((b) => b.key), (i) => ['bands', i, 'key'], 'band mapping', out);
  duplicates(p.components.map((c) => c.key), (i) => ['components', i, 'key'], 'component', out);
  duplicates(p.sop.blocks.map((b) => b.key), (i) => ['sop', 'blocks', i, 'key'], 'SOP block', out);
  duplicates(p.teamExamples.map((t) => t.level), (i) => ['teamExamples', i, 'level'], 'team examples for level', out);

  const forms = new Set(p.forms.map((f) => f.key));
  const scales = new Set(p.scales.map((s) => s.key));
  const bands = new Set(p.bands.map((b) => b.key));
  const components = new Map(p.components.map((c) => [c.key, c]));

  p.forms.forEach((f, fi) =>
    f.questions.forEach((q, qi) => {
      if (q.type === 'rating' && !scales.has(q.scale))
        out.push(issue('CFG_REF_SCALE', ['forms', fi, 'questions', qi, 'scale'], `scale "${q.scale}" is not in scales`));
    }),
  );

  p.components.forEach((c, ci) => {
    const at = (...rest: (string | number)[]): ConfigPath => ['components', ci, ...rest];
    if ('form' in c && !forms.has(c.form)) out.push(issue('CFG_REF_FORM', at('form'), `form "${c.form}" is not in forms`));
    switch (c.type) {
      case 'review':
        if (c.rating && !scales.has(c.rating.scale))
          out.push(issue('CFG_REF_SCALE', at('rating', 'scale'), `scale "${c.rating.scale}" is not in scales`));
        if (c.startsAfter === 'self_review_submitted_or_closed' && !p.components.some((o) => o.type === 'review' && o.role === 'self'))
          out.push(issue('CFG_REF_COMPONENT', at('startsAfter'), 'starts after a self review, but the programme has no self review'));
        break;
      case 'kpi_scorecard': {
        duplicates(c.metrics.map((m) => m.key), (i) => at('metrics', i, 'key'), 'metric', out);
        duplicates(c.profiles.map((pr) => pr.key), (i) => at('profiles', i, 'key'), 'profile', out);
        duplicates(c.bands.map((b) => b.key), (i) => at('bands', i, 'key'), 'band mapping', out);
        const metrics = new Set(c.metrics.map((m) => m.key));
        const scorecardBands = new Set(c.bands.map((b) => b.key));
        c.metrics.forEach((m, mi) => {
          if (m.key === WORK_ETHICS_KPI)
            out.push(issue('CFG_RESERVED_KEY', at('metrics', mi, 'key'), `"${WORK_ETHICS_KPI}" names the work-ethics rating in a profile, so no metric may use it (08 §5.6)`));
          if (m.kind === 'ratio_of')
            for (const side of ['numerator', 'denominator'] as const)
              if (!metrics.has(m[side]) || m[side] === m.key)
                out.push(issue('CFG_REF_METRIC', at('metrics', mi, side), `${side} "${m[side]}" is not another metric of this scorecard`));
          if (m.kind === 'winner_ads')
            for (const parameter of ['winner_roas_cutoff', 'winner_min_spend'] as const)
              if (!c.cycleParameters.includes(parameter))
                out.push(issue('CFG_REF_PARAMETER', at('cycleParameters'), `metric "${m.key}" needs the cycle parameter "${parameter}"`));
        });
        c.profiles.forEach((pr, pi) => {
          // Each KPI once, or its weight would count twice (BR-44).
          duplicates((pr.kpis ?? []).map((k) => k.metric), (ki) => at('profiles', pi, 'kpis', ki, 'metric'), `KPI in profile "${pr.key}"`, out);
          pr.kpis?.forEach((k, ki) => {
            if (!metrics.has(k.metric))
              out.push(issue('CFG_REF_METRIC', at('profiles', pi, 'kpis', ki, 'metric'), `metric "${k.metric}" is not in this scorecard's metrics`));
            if (!scorecardBands.has(k.bands))
              out.push(issue('CFG_REF_BANDS', at('profiles', pi, 'kpis', ki, 'bands'), `band mapping "${k.bands}" is not in this scorecard's bands`));
          });
        });
        if (!scales.has(c.workEthics.scale))
          out.push(issue('CFG_REF_SCALE', at('workEthics', 'scale'), `scale "${c.workEthics.scale}" is not in scales`));
        break;
      }
      case 'company_rating':
        c.moments.forEach((m, mi) =>
          m.before.forEach((key, bi) => {
            if (components.get(key)?.type !== 'feedback')
              out.push(issue('CFG_REF_BEFORE', at('moments', mi, 'before', bi), `"${key}" is not a feedback component of this programme`));
          }),
        );
        break;
      case 'potential_assessment':
        for (const field of ['bands', 'performanceBands'] as const)
          if (!bands.has(c[field])) out.push(issue('CFG_REF_BANDS', at(field), `band mapping "${c[field]}" is not in bands`));
        break;
      default:
        break;
    }
  });

  if (p.firstReview && !components.has(p.firstReview.component))
    out.push(issue('CFG_REF_COMPONENT', ['firstReview', 'component'], `component "${p.firstReview.component}" is not in components`));
  if (p.goals && !scales.has(p.goals.deliveryScale))
    out.push(issue('CFG_REF_SCALE', ['goals', 'deliveryScale'], `scale "${p.goals.deliveryScale}" is not in scales`));
  return out;
}

/** Layer 3: business rules within one programme. */
export function checkProgrammeRules(p: Programme, ctx: ValidationContext): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  const scales = new Map(p.scales.map((s) => [s.key, s]));
  const forms = new Map(p.forms.map((f) => [f.key, f]));
  const components = new Map(p.components.map((c) => [c.key, c]));
  const ofType = <T extends Component['type']>(type: T) => p.components.filter((c): c is ComponentOf<T> => c.type === type);
  const companyRating = ofType('company_rating')[0];
  const hasScorecard = ofType('kpi_scorecard').length > 0;

  // Population (D24, D10): membership is by department, or by platform-owned pods.
  p.population.rules.forEach((rule, i) => {
    if (!rule.departments && !rule.podMembers)
      out.push(issue('CFG_POPULATION_RULE', ['population', 'rules', i], 'a rule must name departments or podMembers (D24)'));
  });

  // Conversation frequency (D4) needs something that counts.
  if (p.conversationFrequency !== null && !p.components.some((c) => c.countsAsConversation))
    out.push(issue('CFG_FREQUENCY', ['conversationFrequency'], 'no component has countsAsConversation: true, so the frequency measures nothing'));

  // First review (CFG-005): a conversation component, without a rating (PM-18).
  if (p.firstReview) {
    const c = components.get(p.firstReview.component);
    const conversation = c?.type === 'checkin' || (c?.type === 'review' && c.role === 'one_on_one');
    if (!conversation)
      out.push(issue('CFG_FIRST_REVIEW', ['firstReview', 'component'], `"${p.firstReview.component}" is not a check-in or a 1:1 review`));
  }

  // Scales (CFG-027, CFG-028).
  p.scales.forEach((s, si) => {
    const values = s.points.map((pt) => pt.value);
    if (values.some((v, i) => i > 0 && v <= (values[i - 1] ?? 0)))
      out.push(issue('CFG_SCALE_POINTS', ['scales', si, 'points'], `point values must ascend without repeats: ${values.join(', ')}`));
    if (s.default !== undefined && !values.includes(s.default))
      out.push(issue('CFG_SCALE_DEFAULT', ['scales', si, 'default'], `default ${s.default} is not a point of "${s.key}"`));
  });

  // Goals (D26: CFG-056, CFG-058).
  if (p.goals) {
    if (p.goals.perPerson.min > p.goals.perPerson.max)
      out.push(issue('CFG_RANGE_ORDER', ['goals', 'perPerson'], `min ${p.goals.perPerson.min} is above max ${p.goals.perPerson.max}`));
    const scale = scales.get(p.goals.deliveryScale);
    if (scale && (scale.points.length < 2 || scale.points.length > 5 || scale.points.some((pt) => pt.companyEquivalent !== undefined)))
      out.push(issue('CFG_GOAL_SCALE', ['goals', 'deliveryScale'], `"${scale.key}" must have 2–5 anchored points and no companyEquivalent: delivery is judged, never mapped by formula (D26)`));
  }

  // Forms (CFG-047).
  p.forms.forEach((f, fi) =>
    f.questions.forEach((q, qi) => {
      if (q.type === 'pointers' && q.min > q.max)
        out.push(issue('CFG_RANGE_ORDER', ['forms', fi, 'questions', qi], `min ${q.min} is above max ${q.max}`));
    }),
  );

  // Programme-level band mappings (talent).
  p.bands.forEach((b, bi) => checkBands(b, ['bands', bi], out));

  // Components.
  p.components.forEach((c, ci) => {
    const at = (...rest: (string | number)[]): ConfigPath => ['components', ci, ...rest];
    switch (c.type) {
      case 'review':
        if (c.rating) {
          const scale = scales.get(c.rating.scale);
          if (scale?.points.some((pt) => pt.companyEquivalent === undefined))
            out.push(issue('CFG_SCALE_UNMAPPED', at('rating', 'scale'), `every point of "${scale.key}" needs a companyEquivalent (D4)`));
        }
        break;
      case 'feedback': {
        if (c.k < FEEDBACK_K_FLOOR) out.push(issue('CFG_K_TOO_LOW', at('k'), `k is ${c.k}; the floor is ${FEEDBACK_K_FLOOR} (CFG-126)`));
        if (c.mode === 'anonymous' && c.raters.min < c.k)
          out.push(issue('CFG_K_TOO_LOW', at('raters', 'min'), `anonymous mode needs at least k = ${c.k} raters, not ${c.raters.min} (AZ-97)`));
        const { min, max, recommended } = c.raters;
        if (min > max || (recommended !== undefined && (recommended < min || recommended > max)))
          out.push(issue('CFG_RANGE_ORDER', at('raters'), `raters need min ≤ recommended ≤ max; got ${min}, ${recommended ?? '-'}, ${max}`));
        const moments = c.rounds.map((r) => r.moment);
        if (moments.length !== FEEDBACK_ROUNDS_PER_YEAR || !RATING_MOMENTS.every((m) => moments.includes(m)))
          out.push(issue('CFG_FEEDBACK_ROUNDS', at('rounds'), `a 360 runs ${FEEDBACK_ROUNDS_PER_YEAR} rounds a year, one before each of ${RATING_MOMENTS.join(' and ')} (D26)`));
        break;
      }
      case 'kpi_scorecard': {
        c.metrics.forEach((m, mi) => {
          if (m.kind === 'imported' && decimalUnits(m.range.min) > decimalUnits(m.range.max))
            out.push(issue('CFG_RANGE_ORDER', at('metrics', mi, 'range'), `min ${m.range.min} is above max ${m.range.max}`));
        });
        c.bands.forEach((b, bi) => {
          checkBands(b, at('bands', bi), out);
          b.bands.forEach((band, i) => {
            if (!onWeeklyRange(band.point))
              out.push(issue('CFG_WEEKLY_POINTS', at('bands', bi, 'bands', i, 'point'), `point ${band.point} of "${b.key}" is outside the weekly score's 1 to ${COMPANY_SCALE_POINTS}`));
          });
        });
        // The work-ethics rating is a KPI point when a profile weights it (M7, 08 §5.6).
        const si = p.scales.findIndex((s) => s.key === c.workEthics.scale);
        p.scales[si]?.points.forEach((pt, i) => {
          if (!onWeeklyRange(pt.value))
            out.push(issue('CFG_WEEKLY_POINTS', ['scales', si, 'points', i, 'value'], `work-ethics point ${pt.value} is outside the weekly score's 1 to ${COMPANY_SCALE_POINTS}`));
        });
        c.profiles.forEach((pr, pi) => {
          if (!pr.kpis) return;
          const sum = pr.kpis.reduce((total, k) => total + k.weight, 0);
          if (sum !== 100) out.push(issue('CFG_WEIGHTS_SUM', at('profiles', pi, 'kpis'), `weights of "${pr.key}" sum to ${sum}, not 100 (BR-44)`));
          pr.kpis.forEach((k, ki) => {
            const mapping = c.bands.find((b) => b.key === k.bands);
            if (mapping && mapping.input !== 'achievement')
              out.push(issue('CFG_BAND_INPUT', at('profiles', pi, 'kpis', ki, 'bands'), `"${mapping.key}" maps ${mapping.input}, but a KPI needs achievement`));
          });
        });
        break;
      }
      case 'company_rating': {
        const keys = c.moments.map((m) => m.key);
        if (keys.length !== RATING_MOMENTS.length || !RATING_MOMENTS.every((m) => keys.includes(m)))
          out.push(issue('CFG_MOMENTS', at('moments'), `a company rating has exactly the moments ${RATING_MOMENTS.join(' and ')} (CFG-008)`));
        c.moments.forEach((m, mi) => {
          if (m.period !== RATING_MOMENT_PERIOD[m.key])
            out.push(issue('CFG_MOMENTS', at('moments', mi, 'period'), `${m.key} covers ${RATING_MOMENT_PERIOD[m.key]}, not ${m.period} (CFG-008)`));
          if (m.before.length === 0)
            out.push(issue('CFG_FEEDBACK_MISSING', at('moments', mi, 'before'), `no 360 runs before the ${m.key} rating (D26: every team, twice a year)`));
        });
        if (!p.guardrails) out.push(issue('CFG_GUARDRAILS_MISSING', ['guardrails'], 'a programme with a company rating needs guardrails (BR-50, BR-51)'));
        if (c.suggestionSource === 'weekly_scores' && !hasScorecard)
          out.push(issue('CFG_SUGGESTION_SOURCE', at('suggestionSource'), 'weekly_scores needs a kpi_scorecard component'));
        break;
      }
      case 'potential_assessment': {
        const inputs = [['bands', 'potential_sum'], ['performanceBands', 'company_rating']] as const;
        for (const [field, input] of inputs) {
          const mapping = p.bands.find((b) => b.key === c[field]);
          if (mapping && mapping.input !== input)
            out.push(issue('CFG_BAND_INPUT', at(field), `"${mapping.key}" maps ${mapping.input}, but ${field} needs ${input}`));
        }
        if (c.gridK < TALENT_GRID_K_FLOOR)
          out.push(issue('CFG_GRID_K_TOO_LOW', at('gridK'), `gridK is ${c.gridK}; the floor is ${TALENT_GRID_K_FLOOR} (CFG-132)`));
        break;
      }
      default:
        break;
    }
  });

  // Guardrails (CFG-110, CFG-112): every signal has a source in this programme.
  if (p.guardrails) {
    const suggests = companyRating?.suggestionSource === 'weekly_scores';
    p.guardrails.noSurprises.signals.forEach((s, si) => {
      const at: ConfigPath = ['guardrails', 'noSurprises', 'signals', si];
      if (s.source === 'checkin_concern_flag') {
        const flagged = ofType('checkin').some((c) => forms.get(c.form)?.questions.some((q) => q.type === 'concern_flag'));
        if (!flagged) out.push(issue('CFG_SIGNAL_SOURCE', at, 'no check-in form has a concern_flag question'));
      } else if (s.source === 'released_quarter_rating') {
        const rated = ofType('review').find((c) => c.rating);
        const top = rated?.rating ? Math.max(...(scales.get(rated.rating.scale)?.points.map((pt) => pt.value) ?? [0])) : 0;
        if (!rated) out.push(issue('CFG_SIGNAL_SOURCE', at, 'no review component gives a quarter rating'));
        else if (s.atOrBelow > top) out.push(issue('CFG_SIGNAL_SOURCE', [...at, 'atOrBelow'], `${s.atOrBelow} is above the scale's top point ${top}`));
      } else if (!suggests) {
        out.push(issue('CFG_SIGNAL_SOURCE', at, 'suggestion_below needs suggestionSource: weekly_scores'));
      }
    });
    p.guardrails.deviation.from.forEach((from, fi) => {
      if (from === 'suggestion' && !suggests)
        out.push(issue('CFG_SIGNAL_SOURCE', ['guardrails', 'deviation', 'from', fi], 'deviation from the suggestion needs suggestionSource: weekly_scores'));
    });
  }

  checkWindows(p, performanceYear(ctx.settings.calendar, ctx.sampleYear), out);
  checkVisibility(p, ctx.ceiling, out);

  // Outputs (CFG-052, CFG-182).
  p.outputs.modes.forEach((mode, mi) => {
    const fed = mode === 'rpt08_weekly' ? hasScorecard : companyRating !== undefined;
    if (!fed) out.push(issue('CFG_OUTPUT_SOURCE', ['outputs', 'modes', mi], `${mode} needs a ${mode === 'rpt08_weekly' ? 'kpi_scorecard' : 'company_rating'} component`));
  });
  if (p.outputs.workEthicsColumn && !(hasScorecard && p.outputs.modes.includes('rpt08_company_rating')))
    out.push(issue('CFG_OUTPUT_SOURCE', ['outputs', 'workEthicsColumn'], 'the work-ethics column needs a kpi_scorecard and the rpt08_company_rating mode'));
  return out;
}

// Input ranges in decimal units (×10⁴). potential_sum: PA-1 to PA-4 on a 1–3 scale (D41); company_rating: 1–5 (D4).
const BAND_INPUT_RANGE: Record<BandMapping['input'], { min: number; max: number | null }> = {
  achievement: { min: 0, max: null },
  potential_sum: { min: 4 * 10_000, max: 12 * 10_000 },
  company_rating: { min: 10_000, max: COMPANY_SCALE_POINTS * 10_000 },
};

/** A weekly KPI point: 1 to 5, the range that lets the suggestion land on the company scale (04 §4.3, D4). */
function onWeeklyRange(point: number): boolean {
  return Number.isInteger(point) && point >= 1 && point <= COMPANY_SCALE_POINTS;
}

/** BR-41: lower bounds inclusive and strictly ascending, starting at the input's minimum, none past its maximum. */
function checkBands(mapping: BandMapping, path: ConfigPath, out: ConfigIssue[]): void {
  const range = BAND_INPUT_RANGE[mapping.input];
  const froms = mapping.bands.map((b) => decimalUnits(b.from));
  if (froms[0] !== range.min)
    out.push(issue('CFG_BAND_GAP', [...path, 'bands', 0, 'from'], `"${mapping.key}" must start at ${range.min / 10_000}, the minimum of ${mapping.input}`));
  froms.forEach((from, i) => {
    const previous = froms[i - 1];
    if (previous !== undefined && from <= previous)
      out.push(issue('CFG_BAND_OVERLAP', [...path, 'bands', i, 'from'], `"${mapping.key}": lower bounds must strictly ascend`));
    if (range.max !== null && from > range.max)
      out.push(issue('CFG_BAND_EMPTY', [...path, 'bands', i, 'from'], `"${mapping.key}": ${from / 10_000} is above the maximum ${range.max / 10_000} of ${mapping.input}`));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Windows in a sample year (08 §4.10; 13 §1.4: open ≤ due ≤ grace ≤ close)
// ---------------------------------------------------------------------------------------------------------------

interface ResolvedWindow {
  period: Period;
  open: ResolvedDay;
  due: ResolvedDay;
  graceEnd: ResolvedDay;
  close: ResolvedDay;
}

function show(d: ResolvedDay): string {
  if (d.anchor === 'period') return isoDate(d.day);
  return d.day === 0 ? 'release_on' : `release_on${d.day > 0 ? '+' : ''}${d.day}d`;
}

/** a ≤ b, or not comparable (one is anchored on the release date, set per cycle). */
function notAfter(a: ResolvedDay, b: ResolvedDay): boolean {
  return a.anchor !== b.anchor || a.day <= b.day;
}

function resolveWindow(w: Window, periods: readonly Period[], weekly: boolean, path: ConfigPath, out: ConfigIssue[]): ResolvedWindow[] {
  for (const field of ['open', 'due', 'close'] as const) {
    const rule = w[field];
    if (rule !== undefined && resolveDateRule(rule, periods[0] ?? { start: 0, end: 0 }, weekly) === 'weekday_outside_weekly') {
      out.push(issue('CFG_WINDOW_RULE', [...path, field], `"${rule}" names a weekday, which only a weekly component can use`));
      return [];
    }
  }
  const resolved: ResolvedWindow[] = [];
  for (const period of periods) {
    const at = (rule: string) => resolveDateRule(rule, period, weekly) as ResolvedDay;
    const open = at(w.open);
    const due = at(w.due);
    const graceEnd = { anchor: due.anchor, day: due.day + days(w.grace) };
    const close = w.close === undefined ? graceEnd : at(w.close);
    resolved.push({ period, open, due, graceEnd, close });
  }
  const failure = resolved.find((r) => !notAfter(r.open, r.due) || !notAfter(r.graceEnd, r.close));
  if (failure) {
    const span = `${isoDate(failure.period.start)} to ${isoDate(failure.period.end)}`;
    const detail = !notAfter(failure.open, failure.due)
      ? `opens ${show(failure.open)} after it is due ${show(failure.due)}`
      : `closes ${show(failure.close)} before its grace ends ${show(failure.graceEnd)}`;
    out.push(issue('CFG_WINDOW_ORDER', path, `${detail} (period ${span})`));
  }
  return resolved;
}

function checkWindows(p: Programme, year: PerformanceYear, out: ConfigIssue[]): void {
  const momentPeriod = (moment: keyof typeof RATING_MOMENT_PERIOD) => (RATING_MOMENT_PERIOD[moment] === 'H1' ? year.h1 : year.full);
  const roundWindows = new Map<string, ResolvedWindow[]>(); // `${feedbackKey}:${moment}` → the feedback window

  p.components.forEach((c, ci) => {
    const at = (...rest: (string | number)[]): ConfigPath => ['components', ci, ...rest];
    switch (c.type) {
      case 'checkin':
        if (c.window && c.cadence === 'monthly') resolveWindow(c.window, year.months, false, at('window'), out);
        break;
      case 'review':
        resolveWindow(c.window, year.quarters, false, at('window'), out);
        break;
      case 'feedback':
        c.rounds.forEach((r, ri) => {
          const periods = [momentPeriod(r.moment)];
          const nomination = resolveWindow(r.nominationWindow, periods, false, at('rounds', ri, 'nominationWindow'), out);
          const feedback = resolveWindow(r.window, periods, false, at('rounds', ri, 'window'), out);
          const [n, f] = [nomination[0], feedback[0]];
          if (n && f && !notAfter(n.close, f.open))
            out.push(issue('CFG_WINDOW_SEQUENCE', at('rounds', ri, 'window', 'open'), `feedback opens ${show(f.open)} before nomination closes ${show(n.close)}`));
          roundWindows.set(`${c.key}:${r.moment}`, feedback);
        });
        break;
      case 'kpi_scorecard': {
        const entry = resolveWindow(c.windows.actualsEntry, year.weeks, true, at('windows', 'actualsEntry'), out);
        const ethics = resolveWindow(c.windows.workEthics, year.weeks, true, at('windows', 'workEthics'), out);
        const late = year.weeks.findIndex((week, i) => {
          const close = resolveDateRule(c.windows.close, week, true);
          if (close === 'weekday_outside_weekly') return false;
          return [entry[i], ethics[i]].some((w) => w !== undefined && !notAfter(w.close, close));
        });
        const week = year.weeks[late];
        if (week) out.push(issue('CFG_WINDOW_ORDER', at('windows', 'close'), `the week closes before its entry or work-ethics window closes (week ${isoDate(week.start)})`));
        break;
      }
      case 'potential_assessment':
        resolveWindow(c.window, [year.full], false, at('window'), out);
        break;
      default:
        break;
    }
  });

  // Rating moments last, so that each 360 round can be checked against the moment it comes before (D26).
  p.components.forEach((c, ci) => {
    if (c.type !== 'company_rating') return;
    c.moments.forEach((m, mi) => {
      const rating = resolveWindow(m.window, [momentPeriod(m.key)], false, ['components', ci, 'moments', mi, 'window'], out)[0];
      m.before.forEach((key, bi) => {
        const feedback = roundWindows.get(`${key}:${m.key}`)?.[0];
        if (rating && feedback && !notAfter(feedback.close, rating.due))
          out.push(issue('CFG_WINDOW_SEQUENCE', ['components', ci, 'moments', mi, 'before', bi], `the 360 "${key}" closes ${show(feedback.close)}, after the ${m.key} rating is due ${show(rating.due)}`));
      });
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Visibility (AZ-29 deny by default, AZ-36 narrow only, BR-35 delegates on check-ins only)
// ---------------------------------------------------------------------------------------------------------------

function checkVisibility(p: Programme, ceiling: ContentCeiling, out: ConfigIssue[]): void {
  const v = p.visibility;
  const has = (type: Component['type']) => p.components.some((c) => c.type === type);
  const missing = (field: string) => out.push(issue('CFG_VISIBILITY_MISSING', ['visibility', field], `the programme has these records, so ${field} must be set`));
  if (has('checkin') && !v.checkinContent) missing('checkinContent');
  if (has('review') && !v.reviewContentBeforeRelease) missing('reviewContentBeforeRelease');
  if (has('review') && !v.reviewContentAfterRelease) missing('reviewContentAfterRelease');
  if (has('kpi_scorecard') && !v.weekly) missing('weekly');

  if (v.checkinContent && !(v.checkinContent.includes('self') && v.checkinContent.includes('primary_manager')))
    out.push(issue('CFG_VISIBILITY_CORE', ['visibility', 'checkinContent'], 'check-in content must include self and primary_manager'));

  for (const field of ['checkinContent', 'reviewContentBeforeRelease', 'reviewContentAfterRelease'] as const) {
    v[field]?.forEach((audience, i) => {
      if (field !== 'checkinContent' && audience === 'delegate')
        out.push(issue('CFG_DELEGATE_SCOPE', ['visibility', field, i], 'delegates act on and see check-ins only (BR-35)'));
      else if (!ceiling[field].includes(audience))
        out.push(issue('CFG_VISIBILITY_WIDENS', ['visibility', field, i], `${audience} is outside 06 §7.1's ceiling for ${field}`));
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The company rating definition and Company settings
// ---------------------------------------------------------------------------------------------------------------

export function validateRatingDefinition(json: unknown): Validated<CompanyRatingDefinition> {
  const parsed = parse(CompanyRatingDefinition, json);
  if (!parsed.value) return parsed;
  const rules = checkRatingDefinition(parsed.value);
  return rules.length > 0 ? { issues: rules } : parsed;
}

export function checkRatingDefinition(d: CompanyRatingDefinition): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  const values = new Set(d.scale.points.map((pt) => pt.value));
  if (values.size !== COMPANY_SCALE_POINTS)
    out.push(issue('CFG_SCALE_POINTS', ['scale', 'points'], `the company scale has each point 1 to ${COMPANY_SCALE_POINTS} exactly once (D4, CFG-020)`));
  d.guardrailMode.forEach((entry, i) => {
    const previous = d.guardrailMode[i - 1];
    if (previous && parseIsoDate(entry.from) <= parseIsoDate(previous.from))
      out.push(issue('CFG_GUARDRAIL_MODE_ORDER', ['guardrailMode', i, 'from'], `${entry.from} is not after ${previous.from}`));
  });
  if (d.distributionK < DISTRIBUTION_K_FLOOR)
    out.push(issue('CFG_DISTRIBUTION_K_TOO_LOW', ['distributionK'], `distributionK is ${d.distributionK}; the floor is ${DISTRIBUTION_K_FLOOR} (CFG-131)`));
  return out;
}

/** Company settings on save (13 §5.2 rule 4): each value in range, then the cross-checks. */
export function validateCompanySettings(json: unknown): Validated<CompanySettings> {
  const parsed = parse(CompanySettings, json);
  if (!parsed.value) return parsed;
  const rules = checkCompanySettings(parsed.value);
  return rules.length > 0 ? { issues: rules } : parsed;
}

export function checkCompanySettings(s: CompanySettings): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  if (s.calendar.quarters === 'calendar' && ![1, 4, 7, 10].includes(s.calendar.performanceYearStartMonth))
    out.push(issue('CFG_CALENDAR_QUARTERS', ['calendar', 'quarters'], `calendar quarters need a year starting in January, April, July or October, not month ${s.calendar.performanceYearStartMonth}`));
  const labels = Object.values(s.ratingScaleLabels).map((l) => l.toLowerCase());
  if (new Set(labels).size !== labels.length)
    out.push(issue('CFG_LABELS_DUPLICATE', ['ratingScaleLabels'], 'the five labels must all be different'));
  const kr = s.objectives.keyResultsPerTeam;
  if (kr.min > kr.max)
    out.push(issue('CFG_RANGE_ORDER', ['objectives', 'keyResultsPerTeam'], `min ${kr.min} is above max ${kr.max}`));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// A set of definition files: each file, then the cross-file rules (layer 3)
// ---------------------------------------------------------------------------------------------------------------

export type DefinitionKind = 'programme' | 'company_rating_definition';

export interface ConfigFile {
  path: string; // repository-relative, '/'-separated
  expectedKind: DefinitionKind; // from the folder (08 §2.1)
  json: unknown;
}

export interface ConfigSetResult {
  programmes: { path: string; definition: Programme }[];
  ratingDefinitions: { path: string; definition: CompanyRatingDefinition }[];
  issues: ConfigIssue[];
}

function field(json: unknown, key: string): unknown {
  return typeof json === 'object' && json !== null ? (json as Record<string, unknown>)[key] : undefined;
}

export function validateConfigSet(files: readonly ConfigFile[], ctx: ValidationContext = DEFAULT_VALIDATION_CONTEXT): ConfigSetResult {
  const result: ConfigSetResult = { programmes: [], ratingDefinitions: [], issues: [] };
  const tag = (file: string, list: ConfigIssue[]) => result.issues.push(...list.map((i) => ({ ...i, file })));
  const ids = new Map<string, string>(); // programme id → the first file that declares it
  let ratingFiles = 0;

  for (const file of files) {
    const kind = field(file.json, 'kind');
    if (kind !== file.expectedKind) {
      tag(file.path, [issue('CFG_KIND', ['kind'], `expected kind "${file.expectedKind}" in this folder, found ${JSON.stringify(kind ?? null)}`)]);
      continue;
    }
    if (file.expectedKind === 'company_rating_definition') {
      ratingFiles++;
      const r = validateRatingDefinition(file.json);
      tag(file.path, r.issues);
      if (r.value) result.ratingDefinitions.push({ path: file.path, definition: r.value });
      continue;
    }
    const r = validateProgramme(file.json, ctx);
    tag(file.path, r.issues);
    if (r.value) result.programmes.push({ path: file.path, definition: r.value });
    const id = field(file.json, 'programme');
    if (typeof id === 'string') {
      const name = (file.path.split('/').pop() ?? '').replace(/\.ya?ml$/, '');
      if (name !== id) tag(file.path, [issue('CFG_FILE_NAME', ['programme'], `the file is named "${name}", but the programme is "${id}"`)]);
      const first = ids.get(id);
      if (first !== undefined) tag(file.path, [issue('CFG_DUPLICATE_PROGRAMME', ['programme'], `"${id}" is also declared in ${first}`)]);
      else ids.set(id, file.path);
    }
  }

  const valid = new Map(result.programmes.map((p) => [p.definition.programme, p]));
  for (const { path, definition } of result.programmes) {
    definition.population.exclusiveWith.forEach((other, i) => {
      const at: ConfigPath = ['population', 'exclusiveWith', i];
      if (other === definition.programme || !ids.has(other))
        tag(path, [issue('CFG_REF_PROGRAMME', at, `"${other}" is not another programme in config/programmes`)]);
      else if (valid.get(other)?.definition.population.exclusiveWith.includes(definition.programme) === false)
        tag(path, [issue('CFG_EXCLUSIVE_ASYMMETRIC', at, `"${other}" doesn't list "${definition.programme}" in its exclusiveWith`)]);
    });
  }
  if (ratingFiles !== 1)
    result.issues.push(issue('CFG_RATING_DEFINITION_COUNT', [], `found ${ratingFiles} company rating definitions; there must be exactly 1`));
  return result;
}
