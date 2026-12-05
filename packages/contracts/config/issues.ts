// Validation codes (08 §4.10). Every failure carries one; the codes are stored in programme_version.validation_json.
// Layer 1 = structure, 2 = references (cross-field), 3 = business rules, including the cross-file checks.
// Layers 4 (simulation) and 5 (diff) run at preview in the app (WI-LL-12).
import type { z } from 'zod';

export type Layer = 1 | 2 | 3;

/** Every rule, its layer and its source. Each has a failing-case test (tools/config-build.test.ts). */
export const CONFIG_RULES = {
  // Layer 1: structure
  CFG_YAML: { layer: 1, rule: 'The file is YAML with unique keys', source: '08 §4.10' },
  CFG_KIND: { layer: 1, rule: "The file's kind matches its folder", source: '08 §2.1' },
  CFG_UNKNOWN_KEY: { layer: 1, rule: 'No key outside the schema', source: '08 §4.10' },
  CFG_TYPE: { layer: 1, rule: 'Each value has its type, and required keys are present', source: '08 §4.10' },
  CFG_RANGE: { layer: 1, rule: 'Numbers, lengths and counts are within their allowed range', source: '13 §3' },
  CFG_FORMAT: { layer: 1, rule: 'Keys, ids, day counts, date rules and decimals match their format', source: '08 §4.1' },
  CFG_VALUE: { layer: 1, rule: 'Enumerated and fixed values are one of the allowed values', source: '08 §4' },
  // Layer 2: references
  CFG_DUPLICATE_KEY: { layer: 2, rule: 'Keys and question ids are unique where they are referenced', source: '08 §4.10' },
  CFG_REF_FORM: { layer: 2, rule: "A component's form exists", source: '08 §4.10' },
  CFG_REF_SCALE: { layer: 2, rule: 'A referenced scale exists', source: '08 §4.10' },
  CFG_REF_BANDS: { layer: 2, rule: 'A referenced band mapping exists', source: '08 §4.10' },
  CFG_REF_METRIC: { layer: 2, rule: 'A referenced metric exists', source: '08 §4.10' },
  CFG_REF_PARAMETER: { layer: 2, rule: "A metric's cycle parameters are declared", source: 'M6, CFG-177' },
  CFG_REF_COMPONENT: { layer: 2, rule: 'A referenced component exists', source: '08 §4.10, CFG-005' },
  CFG_REF_BEFORE: { layer: 2, rule: "A rating moment's `before` items are feedback components", source: '08 §4.10' },
  CFG_RESERVED_KEY: { layer: 2, rule: 'work_ethics names the work-ethics rating in a profile, so no metric uses it', source: '08 §5.6, M7' },
  // Layer 3: business rules
  CFG_POPULATION_RULE: { layer: 3, rule: 'Each population rule names departments or pod members', source: 'D24, D10, CFG-040' },
  CFG_FREQUENCY: { layer: 3, rule: 'A conversation frequency has a component that counts as a conversation', source: 'D4, CFG-044, CFG-045' },
  CFG_FIRST_REVIEW: { layer: 3, rule: 'The first review is a conversation component: a check-in or a 1:1', source: 'D6, CFG-005, PM-18' },
  CFG_RANGE_ORDER: { layer: 3, rule: 'A minimum is at most its maximum', source: '13 §3' },
  CFG_SCALE_POINTS: { layer: 3, rule: "A scale's points ascend without repeats; the company scale is 1 to 5", source: 'D4, CFG-020, CFG-027' },
  CFG_SCALE_DEFAULT: { layer: 3, rule: "A scale's default is one of its points", source: 'CFG-028' },
  CFG_SCALE_UNMAPPED: { layer: 3, rule: "A team rating scale maps every point onto the company scale", source: 'D4, BR-46, CFG-027' },
  CFG_GOAL_SCALE: { layer: 3, rule: 'The goal delivery scale has 2–5 anchored points and no company mapping', source: 'D26, CFG-058' },
  CFG_BAND_GAP: { layer: 3, rule: "Bands start at the input's minimum", source: 'BR-41' },
  CFG_BAND_OVERLAP: { layer: 3, rule: 'Band lower bounds strictly ascend', source: 'BR-41' },
  CFG_BAND_EMPTY: { layer: 3, rule: "No band starts above the input's maximum", source: 'BR-41' },
  CFG_BAND_INPUT: { layer: 3, rule: 'A band mapping is used for the input it maps', source: 'BR-41, D40, D41' },
  CFG_WEIGHTS_SUM: { layer: 3, rule: 'Profile weights sum to 100', source: 'BR-44, CFG-173' },
  CFG_WEEKLY_POINTS: { layer: 3, rule: "KPI band points and the work-ethics scale's points are within 1–5, the weekly score's range", source: '04 §4.3, BR-44, M7' },
  CFG_K_TOO_LOW: { layer: 3, rule: 'Feedback k is at least 3; anonymous mode needs at least k raters', source: 'D54, CFG-126, AZ-97' },
  CFG_GRID_K_TOO_LOW: { layer: 3, rule: 'Talent grid k is at least 10', source: 'D44, CFG-132' },
  CFG_DISTRIBUTION_K_TOO_LOW: { layer: 3, rule: 'Distribution k is at least 5', source: 'D44, CFG-131' },
  CFG_FEEDBACK_ROUNDS: { layer: 3, rule: 'A 360 has one round before each rating moment', source: 'D26, CFG-129' },
  CFG_FEEDBACK_MISSING: { layer: 3, rule: 'Each rating moment has a 360 before it', source: 'D26, CFG-129' },
  CFG_MOMENTS: { layer: 3, rule: 'A company rating has the mid-year (H1) and annual (full year) moments, once each', source: 'D4, CFG-008' },
  CFG_GUARDRAILS_MISSING: { layer: 3, rule: 'A programme with a company rating has guardrails', source: '08 §4.10, BR-50' },
  CFG_SIGNAL_SOURCE: { layer: 3, rule: 'Concern signals and deviation references come from components the programme has', source: 'PM-06, PM-08, CFG-110, CFG-112' },
  CFG_SUGGESTION_SOURCE: { layer: 3, rule: 'A weekly-score suggestion needs a KPI scorecard', source: 'PM-04, PM-05, CFG-030' },
  CFG_WINDOW_RULE: { layer: 3, rule: 'Weekday date rules are used only in weekly components', source: '08 §4.1' },
  CFG_WINDOW_ORDER: { layer: 3, rule: 'open ≤ due ≤ due + grace ≤ close for every window in a sample year', source: '08 §4.10, 13 §1.4' },
  CFG_WINDOW_SEQUENCE: { layer: 3, rule: 'Nomination ends before feedback opens; the 360 closes before the rating is due', source: 'D26, CFG-060' },
  CFG_VISIBILITY_MISSING: { layer: 3, rule: 'Each record type the programme has declares its audience', source: 'AZ-29, AZ-36' },
  CFG_VISIBILITY_CORE: { layer: 3, rule: 'Check-in content includes the subject and the primary manager', source: '08 §4.6' },
  CFG_VISIBILITY_WIDENS: { layer: 3, rule: "Visibility only narrows 06 §7.1's ceiling", source: 'AZ-36, CFG-134' },
  CFG_DELEGATE_SCOPE: { layer: 3, rule: 'Delegates see check-ins only', source: 'BR-35' },
  CFG_OUTPUT_SOURCE: { layer: 3, rule: 'An export mode or column has the component that feeds it', source: 'CFG-052, CFG-182' },
  CFG_GUARDRAIL_MODE_ORDER: { layer: 3, rule: 'Guardrail mode dates strictly ascend', source: 'CFG-113' },
  CFG_CALENDAR_QUARTERS: { layer: 3, rule: 'Calendar quarters need a year starting in January, April, July or October', source: 'CFG-002' },
  CFG_LABELS_DUPLICATE: { layer: 3, rule: 'The five company scale labels are all different', source: 'CFG-021' },
  // Layer 3: cross-file
  CFG_FILE_NAME: { layer: 3, rule: "A programme file is named after its programme id", source: '08 §4.11' },
  CFG_DUPLICATE_PROGRAMME: { layer: 3, rule: 'Programme ids are unique', source: '08 §4.9' },
  CFG_REF_PROGRAMME: { layer: 3, rule: '`exclusiveWith` names other programmes that exist', source: '08 §4.9' },
  CFG_EXCLUSIVE_ASYMMETRIC: { layer: 3, rule: '`exclusiveWith` is listed on both sides', source: '08 §4.9' },
  CFG_RATING_DEFINITION_COUNT: { layer: 3, rule: 'There is exactly one company rating definition', source: 'D4, 08 §4.12' },
} as const satisfies Record<string, { layer: Layer; rule: string; source: string }>;

export type ConfigCode = keyof typeof CONFIG_RULES;
export type ConfigPath = readonly (string | number)[];

export interface ConfigIssue {
  layer: Layer;
  code: ConfigCode;
  path: ConfigPath;
  message: string;
  file?: string;
}

export function issue(code: ConfigCode, path: ConfigPath, message: string): ConfigIssue {
  return { layer: CONFIG_RULES[code].layer, code, path, message };
}

/** ['components', 0, 'form'] → 'components[0].form' */
export function formatPath(path: ConfigPath): string {
  let out = '';
  for (const part of path) out += typeof part === 'number' ? `[${part}]` : out === '' ? part : `.${part}`;
  return out === '' ? '(root)' : out;
}

function valueAt(input: unknown, path: ConfigPath): unknown {
  let value = input;
  for (const part of path) value = typeof value === 'object' && value !== null ? (value as Record<string | number, unknown>)[part] : undefined;
  return value;
}

/** Layer 1: one issue per zod issue, with 08's codes. A missing required key is CFG_TYPE, whatever its schema. */
export function fromZod(error: z.ZodError, input: unknown): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  for (const zi of error.issues) {
    const path = zi.path.filter((p): p is string | number => typeof p !== 'symbol');
    if (zi.code !== 'unrecognized_keys' && valueAt(input, path) === undefined) {
      out.push(issue('CFG_TYPE', path, `required: ${zi.message}`));
      continue;
    }
    switch (zi.code) {
      case 'unrecognized_keys':
        for (const key of zi.keys) out.push(issue('CFG_UNKNOWN_KEY', [...path, key], `unknown key "${key}"`));
        break;
      case 'invalid_type':
        out.push(issue('CFG_TYPE', path, zi.message));
        break;
      case 'too_small':
      case 'too_big':
      case 'not_multiple_of':
        out.push(issue('CFG_RANGE', path, zi.message));
        break;
      case 'invalid_format':
        out.push(issue('CFG_FORMAT', path, zi.message));
        break;
      default:
        out.push(issue('CFG_VALUE', path, zi.message));
    }
  }
  return out;
}
