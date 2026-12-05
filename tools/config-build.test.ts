// The shipped definitions pass layers 1–3, and every rule in CONFIG_RULES has a failing case (NFR-17).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  CONFIG_RULES,
  validateCompanySettings,
  validateConfigSet,
  validateProgramme,
  validateRatingDefinition,
  type ConfigCode,
  type ConfigFile,
  type ConfigIssue,
} from '@pms/contracts';
import { buildOutputs, canonicalJson, checkSources, formatIssue, readSources } from './config-load.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const PATHS = {
  tech: 'config/programmes/tech-growth-checkins.yaml',
  product: 'config/programmes/product-quarterly-review.yaml',
  pods: 'config/programmes/perf-marketing-weekly.yaml',
  monthly: 'config/programmes/monthly-checkins.yaml',
  rating: 'config/company-rating/company-rating.yaml',
} as const;
type Base = keyof typeof PATHS;

// Test fixtures are edited freely, so they are untyped JSON.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const text = (base: Base) => readFileSync(join(repoRoot, PATHS[base]), 'utf8');
const json = (base: Base): J => parse(text(base));
const edit = (base: Base | J, change: (d: J) => void): J => {
  const d = typeof base === 'string' ? json(base as Base) : structuredClone(base);
  change(d);
  return d;
};
const programme = (base: Base | J, change: (d: J) => void = () => {}) => validateProgramme(edit(base, change)).issues;
const fileOf = (base: Base, change: (d: J) => void = () => {}): ConfigFile => ({
  path: PATHS[base],
  expectedKind: base === 'rating' ? 'company_rating_definition' : 'programme',
  json: edit(base, change),
});
const allFiles = (): ConfigFile[] => (Object.keys(PATHS) as Base[]).map((b) => fileOf(b));
const component = (d: J, type: string): J => d.components.find((c: J) => c.type === type);

// The talent review is G4 and not shipped yet (its first run is April–May 2028); this fixture covers its rules.
const talent: J = {
  kind: 'programme', schemaVersion: 1, programme: 'talent-review', title: 'Annual talent review', ownerRole: 'programme_owner',
  population: { rules: [{ departments: ['<every department in scope>'] }], exclusiveWith: [] },
  joinerMinDaysRemaining: 0,
  conversationFrequency: null,
  reviewers: { default: 'primary_manager_at_open' },
  scales: [{ key: 'potential_3pt', points: [1, 2, 3].map((value) => ({ value, label: `<label ${value}>`, descriptor: '<05 PA anchors>' })) }],
  bands: [
    { key: 'potential_bands', input: 'potential_sum', bands: [{ from: '4', point: 1 }, { from: '7', point: 2 }, { from: '11', point: 3 }] },
    { key: 'performance_bands', input: 'company_rating', bands: [{ from: '1', point: 1 }, { from: '3', point: 2 }, { from: '4', point: 3 }] },
  ],
  forms: [{
    key: 'potential_form', title: 'Potential assessment',
    questions: [
      ...[1, 2, 3, 4].map((n) => ({ type: 'anchored_3pt', id: `pa${n}`, label: `<PA-${n}>`, anchors: ['<low>', '<medium>', '<high>'] })),
      { type: 'choice', id: 'pa5', label: '<PA-5>', options: [{ value: 'discussed', label: '<option>' }, { value: 'not_discussed', label: '<option>' }] },
      { type: 'pointers', id: 'pa6', label: 'Evidence', min: 1, max: 3, maxChars: 500 }, // 08 §4.13 says 600; pointers allow 500 (08 §4.2, CFG-047)
    ],
  }],
  components: [{
    key: 'potential_assessment', type: 'potential_assessment', label: 'Potential assessment', gate: 'G4', form: 'potential_form',
    bands: 'potential_bands', performanceBands: 'performance_bands', window: { open: 'period_end+10d', due: 'period_end+40d' },
    eligibility: { ratingTenureDaysMin: 180, employmentTypes: ['employee', 'contract'], interns: 'exclude' },
  }],
  visibility: { hrContent: 'case_grant_only' },
  sop: { blocks: [{ key: 'intro', body: '<intro>' }, { key: 'faq', body: '<faq>' }] },
};

const set = (files: ConfigFile[]) => validateConfigSet(files).issues;

/**
 * Failing cases for every rule: one entry per code, one thunk per branch of the rule. Each thunk returns the issues
 * it raises, and the rule's code must be among them for every thunk.
 */
type Case = () => readonly ConfigIssue[];
const scorecard = (change: (s: J) => void) => (d: J) => change(component(d, 'kpi_scorecard'));
const FAILING_CASES: Record<ConfigCode, readonly Case[]> = {
  // Layer 1
  CFG_YAML: [() => checkSources([{ path: PATHS.tech, text: 'kind: programme\nkind: programme\n' }]).issues],
  CFG_KIND: [
    () => set([{ ...fileOf('rating'), expectedKind: 'programme' }]),
    () => checkSources([{ path: 'config/elsewhere/a.yaml', text: 'kind: programme\n' }]).issues,
  ],
  CFG_UNKNOWN_KEY: [() => programme('tech', (d) => (d.calendar = { performanceYearStart: '04-01' }))], // 08's calendar block is gone (D5)
  CFG_TYPE: [
    () => programme('tech', (d) => delete d.conversationFrequency),
    () => programme('pods', scorecard((s) => delete s.profiles[0].kpis[0].bands)), // a metric KPI needs its bands
  ],
  CFG_RANGE: [() => programme('tech', (d) => (d.components[0].acknowledge.dueDays = 31))],
  CFG_FORMAT: [() => programme('tech', (d) => (d.components[0].window.due = 'end_of_month'))],
  CFG_VALUE: [() => programme('pods', scorecard((s) => (s.source = 'csv_import')))], // D10
  // Layer 2
  CFG_DUPLICATE_KEY: [
    () => programme('tech', (d) => (d.forms[0].questions[1].id = 'conversation_date')),
    () => programme('tech', (d) => (d.forms[1].key = 'monthly_checkin_form')),
    () => programme('pods', (d) => (d.scales[1].key = 'kpi_points')),
    () => programme(talent, (d) => (d.bands[1].key = 'potential_bands')),
    () => programme('tech', (d) => (d.components[1].key = 'monthly_checkin')),
    () => programme('tech', (d) => (d.sop.blocks[1].key = 'intro')),
    () => programme('tech', (d) => (d.teamExamples = [{ level: 3, examples: ['<a>'] }, { level: 3, examples: ['<b>'] }])),
    () => programme('pods', scorecard((s) => (s.metrics[1].key = 'ad_spend'))),
    () => programme('pods', scorecard((s) => (s.profiles[1].key = 'media_buyer'))),
    () => programme('pods', scorecard((s) => s.bands.push(structuredClone(s.bands[0])))),
    () => programme('pods', scorecard((s) => s.profiles[0].kpis.push({ metric: 'roas', weight: 10, bands: 'achievement_points' }))), // BR-44
  ],
  CFG_REF_FORM: [() => programme('tech', (d) => (d.components[0].form = 'missing_form'))],
  CFG_REF_SCALE: [
    () => programme('tech', (d) => (d.goals.deliveryScale = 'missing_scale')),
    () => programme('product', (d) => (d.forms[1].questions[1].scale = 'missing_scale')),
    () => programme('product', (d) => (d.components[1].rating.scale = 'missing_scale')), // the manager review's rating
    () => programme('pods', scorecard((s) => (s.workEthics.scale = 'missing_scale'))),
  ],
  CFG_REF_BANDS: [
    () => programme('pods', scorecard((s) => (s.profiles[0].kpis[0].bands = 'missing_bands'))),
    () => programme(talent, (d) => (d.components[0].bands = 'missing_bands')),
    () => programme(talent, (d) => (d.components[0].performanceBands = 'missing_bands')),
  ],
  CFG_REF_METRIC: [
    () => programme('pods', scorecard((s) => (s.metrics[2].denominator = 'missing_metric'))),
    () => programme('pods', scorecard((s) => (s.metrics[2].numerator = 'roas'))), // a ratio of itself
    () => programme('pods', scorecard((s) => (s.profiles[0].kpis[0].metric = 'missing_metric'))),
  ],
  CFG_REF_PARAMETER: [() => programme('pods', scorecard((s) => (s.cycleParameters = ['eligibility_min_spend'])))],
  CFG_REF_COMPONENT: [
    () => programme('tech', (d) => (d.firstReview.component = 'missing_component')),
    () => programme('product', (d) => (d.components = d.components.filter((c: J) => c.key !== 'self_review'))), // startsAfter a self review
  ],
  CFG_REF_BEFORE: [
    () => programme('tech', (d) => (component(d, 'company_rating').moments[0].before = ['monthly_checkin'])),
    () => programme('tech', (d) => (component(d, 'company_rating').moments[0].before = ['missing_component'])),
  ],
  CFG_RESERVED_KEY: [() => programme('pods', scorecard((s) => s.metrics.push({ ...s.metrics[0], key: 'work_ethics', label: 'Work ethics' })))], // 08 §5.6
  // Layer 3
  CFG_POPULATION_RULE: [() => programme('tech', (d) => (d.population.rules = [{ designationsIn: ['<designation>'] }]))],
  CFG_FREQUENCY: [() => programme('monthly', (d) => d.components.forEach((c: J) => (c.countsAsConversation = false)))],
  CFG_FIRST_REVIEW: [
    () => programme('tech', (d) => (d.firstReview.component = 'company_rating')),
    () => programme('product', (d) => (d.firstReview.component = 'manager_review')),
  ],
  CFG_RANGE_ORDER: [
    () => programme('tech', (d) => (d.goals.perPerson = { min: 3, max: 2 })),
    () => programme('tech', (d) => Object.assign(d.forms[0].questions[1], { min: 4, max: 3 })),
    () => programme('tech', (d) => (component(d, 'feedback').raters = { min: 4, max: 3 })),
    () => programme('product', (d) => (component(d, 'feedback').raters.recommended = 6)),
    () => programme('pods', scorecard((s) => (s.metrics[0].range = { min: '10', max: '5' }))),
    () => validateCompanySettings({ objectives: { keyResultsPerTeam: { min: 4, max: 3 } } }).issues,
  ],
  CFG_SCALE_POINTS: [
    () => programme('pods', (d) => (d.scales[0].points[1].value = 1)),
    () => programme('pods', (d) => d.scales[0].points.reverse()),
    () => validateRatingDefinition(edit('rating', (d) => (d.scale.points[1].value = 5))).issues,
  ],
  CFG_SCALE_DEFAULT: [() => programme('pods', (d) => (d.scales[1].default = 7))],
  CFG_SCALE_UNMAPPED: [() => programme('product', (d) => delete d.scales[0].points[0].companyEquivalent)],
  CFG_GOAL_SCALE: [
    () => programme('tech', (d) => (d.scales[0].points[0].companyEquivalent = 2)),
    () => programme('tech', (d) => d.scales[0].points.push(...[4, 5, 6].map((value) => ({ value, label: '<label>', descriptor: '<anchor>' })))),
  ],
  CFG_BAND_GAP: [
    () => programme('pods', scorecard((s) => (s.bands[0].bands[0].from = '0.5'))),
    () => programme(talent, (d) => (d.bands[0].bands[0].from = '5')),
  ],
  CFG_BAND_OVERLAP: [
    () => programme('pods', scorecard((s) => (s.bands[0].bands[2].from = '0.8'))),
    () => programme('pods', scorecard((s) => (s.bands[0].bands[2].from = '0.79'))),
  ],
  CFG_BAND_EMPTY: [() => programme(talent, (d) => (d.bands[1].bands[2].from = '6'))],
  CFG_BAND_INPUT: [
    () => programme(talent, (d) => ([d.components[0].bands, d.components[0].performanceBands] = ['performance_bands', 'potential_bands'])),
    () => programme('pods', scorecard((s) => Object.assign(s.bands[0], { input: 'company_rating', bands: [{ from: '1', point: 1 }, { from: '3', point: 3 }] }))),
  ],
  CFG_WEIGHTS_SUM: [() => programme('pods', scorecard((s) => (s.profiles[0].kpis[0].weight = 40)))],
  CFG_WEEKLY_POINTS: [
    () => programme('pods', scorecard((s) => (s.bands[0].bands[4].point = 6))), // a KPI band point
    () => programme('pods', (d) => d.scales.find((s: J) => s.key === 'work_ethics').points.push({ value: 6, label: '6', descriptor: '<descriptor>' })),
  ],
  CFG_K_TOO_LOW: [
    () => programme('tech', (d) => (component(d, 'feedback').k = 2)),
    () => programme('product', (d) => (component(d, 'feedback').raters.min = 2)),
  ],
  CFG_GRID_K_TOO_LOW: [() => programme(talent, (d) => (d.components[0].gridK = 9))],
  CFG_DISTRIBUTION_K_TOO_LOW: [() => validateRatingDefinition(edit('rating', (d) => (d.distributionK = 4))).issues],
  CFG_FEEDBACK_ROUNDS: [
    () => programme('tech', (d) => component(d, 'feedback').rounds.pop()),
    () => programme('tech', (d) => (component(d, 'feedback').rounds[1].moment = 'mid_year')),
  ],
  CFG_FEEDBACK_MISSING: [() => programme('tech', (d) => (component(d, 'company_rating').moments[0].before = []))],
  CFG_MOMENTS: [
    () => programme('tech', (d) => (component(d, 'company_rating').moments[0].period = 'full_year')),
    () => programme('tech', (d) => component(d, 'company_rating').moments.pop()),
    () => programme('tech', (d) => Object.assign(component(d, 'company_rating').moments[1], { key: 'mid_year', period: 'H1' })),
  ],
  CFG_GUARDRAILS_MISSING: [() => programme('tech', (d) => delete d.guardrails)],
  CFG_SIGNAL_SOURCE: [
    () => programme('tech', (d) => (d.guardrails.noSurprises.signals = [{ source: 'suggestion_below', threshold: 3 }])),
    () => programme('tech', (d) => (d.guardrails.noSurprises.signals = [{ source: 'released_quarter_rating', atOrBelow: 1, n: 1 }])),
    () => programme('product', (d) => (d.guardrails.noSurprises.signals[0].atOrBelow = 5)),
    () => programme('pods', (d) => (d.guardrails.noSurprises.signals = [{ source: 'checkin_concern_flag', n: 2 }])),
    () => programme('tech', (d) => (d.guardrails.deviation.from = ['suggestion'])),
  ],
  CFG_SUGGESTION_SOURCE: [() => programme('tech', (d) => (component(d, 'company_rating').suggestionSource = 'weekly_scores'))],
  CFG_WINDOW_RULE: [() => programme('tech', (d) => (d.components[0].window.due = 'fri'))],
  CFG_WINDOW_ORDER: [
    () => programme('tech', (d) => (d.components[0].window = { open: 'period_end', due: 'period_start' })),
    () => programme('tech', (d) => (d.components[0].window.close = 'last_working_day')), // closes before the 5 days' grace ends
    () => programme('pods', scorecard((s) => (s.windows.close = 'period_end+2d'))),
    () => programme('tech', (d) => (component(d, 'company_rating').moments[0].window = { open: 'period_end+21d', due: 'period_end+20d' })),
    () => programme('product', (d) => (d.components[0].window = { open: 'period_end+6d', due: 'period_end+5d' })),
  ],
  CFG_WINDOW_SEQUENCE: [
    () => programme('tech', (d) => (component(d, 'feedback').rounds[1].window.due = 'period_end-5d')), // after the annual rating is due
    () => programme('tech', (d) => (component(d, 'feedback').rounds[0].window.open = 'period_end-40d')), // before nomination closes
  ],
  CFG_VISIBILITY_MISSING: [
    () => programme('tech', (d) => delete d.visibility.checkinContent),
    () => programme('product', (d) => delete d.visibility.reviewContentBeforeRelease),
    () => programme('product', (d) => delete d.visibility.reviewContentAfterRelease),
    () => programme('pods', (d) => delete d.visibility.weekly),
  ],
  CFG_VISIBILITY_CORE: [
    () => programme('tech', (d) => (d.visibility.checkinContent = ['self', 'delegate'])),
    () => programme('tech', (d) => (d.visibility.checkinContent = ['primary_manager', 'delegate'])),
  ],
  CFG_VISIBILITY_WIDENS: [
    () => programme('product', (d) => d.visibility.reviewContentBeforeRelease.push('skip_level')),
    () => programme('product', (d) => d.visibility.reviewContentBeforeRelease.push('department_head')),
  ],
  CFG_DELEGATE_SCOPE: [
    () => programme('product', (d) => d.visibility.reviewContentAfterRelease.push('delegate')),
    () => programme('product', (d) => d.visibility.reviewContentBeforeRelease.push('delegate')),
  ],
  CFG_OUTPUT_SOURCE: [
    () => programme('tech', (d) => (d.outputs.modes = ['rpt08_weekly'])),
    () => programme(talent, (d) => (d.outputs = { modes: ['rpt08_company_rating'] })),
    () => programme('tech', (d) => (d.outputs.workEthicsColumn = true)),
  ],
  CFG_GUARDRAIL_MODE_ORDER: [
    () => validateRatingDefinition(edit('rating', (d) => d.guardrailMode.push({ from: '2027-04-01', mode: 'block' }))).issues,
    () => validateRatingDefinition(edit('rating', (d) => d.guardrailMode.push({ from: '2026-04-01', mode: 'block' }))).issues,
  ],
  CFG_CALENDAR_QUARTERS: [() => validateCompanySettings({ calendar: { performanceYearStartMonth: 2 } }).issues],
  CFG_LABELS_DUPLICATE: [() => validateCompanySettings({ ratingScaleLabels: { '1': 'A', '2': 'a', '3': 'C', '4': 'D', '5': 'E' } }).issues],
  // Layer 3, cross-file
  CFG_FILE_NAME: [() => set([{ ...fileOf('tech'), path: 'config/programmes/tech.yaml' }, fileOf('rating')])],
  CFG_DUPLICATE_PROGRAMME: [() => set([...allFiles(), { ...fileOf('tech'), path: 'config/programmes/copy/tech-growth-checkins.yaml' }])],
  CFG_REF_PROGRAMME: [
    () => set(allFiles().map((f) => (f.path === PATHS.tech ? fileOf('tech', (d) => d.population.exclusiveWith.push('missing-programme')) : f))),
    () => set(allFiles().map((f) => (f.path === PATHS.tech ? fileOf('tech', (d) => d.population.exclusiveWith.push('tech-growth-checkins')) : f))),
  ],
  CFG_EXCLUSIVE_ASYMMETRIC: [
    () => set(allFiles().map((f) => (f.path === PATHS.product ? fileOf('product', (d) => (d.population.exclusiveWith = ['perf-marketing-weekly', 'monthly-checkins'])) : f))),
  ],
  CFG_RATING_DEFINITION_COUNT: [
    () => set(allFiles().filter((f) => f.expectedKind === 'programme')),
    () => set([...allFiles(), { ...fileOf('rating'), path: 'config/company-rating/second.yaml' }]),
  ],
};

describe('the shipped definitions', () => {
  it('pass layers 1–3: four programmes and one rating definition', () => {
    const { sets, issues } = checkSources(readSources(repoRoot));
    expect(issues.map(formatIssue)).toEqual([]);
    expect(sets.programmes.map((p) => p.definition.programme).sort()).toEqual([
      'monthly-checkins', 'perf-marketing-weekly', 'product-quarterly-review', 'tech-growth-checkins',
    ]);
    expect(sets.ratingDefinitions).toHaveLength(1);
  });

  it('leave company defaults to Company settings (13 §2.3) and carry the decisions of 4–5 Dec', () => {
    const { sets } = checkSources(readSources(repoRoot));
    const byId = new Map(sets.programmes.map((p) => [p.definition.programme, p.definition]));
    for (const p of byId.values()) {
      expect(p).not.toHaveProperty('calendar'); // D5
      for (const c of p.components) if ('eligibility' in c) expect(c.eligibility.ratingTenureDaysMin).toBeUndefined(); // D6 default
      const rating = p.components.find((c) => c.type === 'company_rating');
      expect(rating && 'moments' in rating && rating.moments.every((m) => m.before.length === 1)).toBe(true); // D26: 360 before each
    }
    expect(byId.get('tech-growth-checkins')?.conversationFrequency).toBe('monthly'); // D4
    expect(byId.get('product-quarterly-review')?.conversationFrequency).toBe('quarterly');
    expect(byId.get('product-quarterly-review')?.goals?.perPerson).toEqual({ min: 1, max: 3 }); // D26
    const scorecard = byId.get('perf-marketing-weekly')?.components.find((c) => c.type === 'kpi_scorecard');
    expect(scorecard && 'source' in scorecard && scorecard.source).toBe('manager_entry'); // D10
  });

  it('the talent fixture passes, so its failing cases test one rule each', () => {
    expect(validateProgramme(talent).issues).toEqual([]);
  });
});

describe('every validation rule has a failing case', () => {
  it('covers exactly the codes in CONFIG_RULES', () => {
    expect(Object.keys(FAILING_CASES).sort()).toEqual(Object.keys(CONFIG_RULES).sort());
  });

  it.each(Object.keys(FAILING_CASES) as ConfigCode[])('%s', (code) => {
    FAILING_CASES[code].forEach((raise, branch) => {
      const issues = raise();
      expect(issues.map((i) => i.code), `${code}, case ${branch + 1}`).toContain(code);
      for (const i of issues.filter((x) => x.code === code)) expect(i.layer).toBe(CONFIG_RULES[code].layer);
    });
  });

  it('stops at the first failing layer, so a broken reference raises no business-rule noise', () => {
    const issues = programme('tech', (d) => {
      d.components[0].form = 'missing_form';
      delete d.guardrails;
    });
    expect(issues.map((i) => i.code)).toEqual(['CFG_REF_FORM']);
  });
});

describe('the build tool', () => {
  it('points each issue at its file, line and path', () => {
    const source = text('tech').replace('    form: monthly_checkin_form\n', '    form: missing_form\n');
    const line = source.split('\n').findIndex((l) => l === '    form: missing_form') + 1;
    const [found] = checkSources([{ path: PATHS.tech, text: source }, ...(['product', 'pods', 'monthly', 'rating'] as const).map((b) => ({ path: PATHS[b], text: text(b) }))]).issues;
    expect(found).toMatchObject({ code: 'CFG_REF_FORM', file: PATHS.tech, line });
    expect(formatIssue(found as NonNullable<typeof found>)).toBe(
      `${PATHS.tech}:${line}:11 CFG_REF_FORM (layer 2) components[0].form: form "missing_form" is not in forms`,
    );
  });

  it('hashes canonical JSON, so key order in the YAML does not change a version', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { f: 1, e: 0 }], c: null } })).toBe('{"a":{"c":null,"d":[2,{"e":0,"f":1}]},"b":1}');
    const { sets } = checkSources(readSources(repoRoot));
    const outputs = buildOutputs(sets);
    expect(outputs['programmes.json'].programmes).toHaveLength(4);
    expect(outputs['programmes.json'].programmes.every((p) => /^[0-9a-f]{64}$/.test(p.sha256))).toBe(true);
    expect(outputs['company-rating.json'].ratingDefinition?.definition.kind).toBe('company_rating_definition');
  });
});
