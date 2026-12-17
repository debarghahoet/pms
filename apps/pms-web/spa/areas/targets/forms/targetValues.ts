// A target's definition as the form holds it: the values, the checks that run before anything is sent, and the body the API
// takes. Pure, so it is tested alone.
import { toThousandths, type WsTarget, type WsTargetUnit, type WsTargetUpdate } from '@pms/contracts/api';
import { TARGETS } from '../copy.ts';
import { periodIsValid, type PeriodPreset, periodPresets } from './periods.ts';

export const MAX_TARGET_UNITS = 1_000_000_000;

export interface TargetValues {
  metricName: string;
  unit: WsTargetUnit;
  direction: WsTarget['direction'];
  aggregation: WsTarget['aggregation'];
  cadence: WsTarget['cadence'];
  period: PeriodPreset['key'] | 'custom';
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  /** In the unit's own figures (the API takes thousandths); null while the field is empty. */
  targetValue: number | null;
  /** The goal it counts toward: a goal's id, or `NO_GOAL`. */
  goal: string;
}

/** The Goal field's "No goal": the target counts toward no goal. */
export const NO_GOAL = 'none';

/** A new target's defaults: this month, a number, higher is better, the sum of daily entries. */
export function newValues(today: string): TargetValues {
  const [month] = periodPresets(today);
  return {
    metricName: '',
    unit: 'number',
    direction: 'higher',
    aggregation: 'sum',
    cadence: 'daily',
    period: 'month',
    periodLabel: month?.label ?? '',
    periodFrom: month?.from ?? today,
    periodTo: month?.to ?? today,
    targetValue: null,
    goal: NO_GOAL,
  };
}

/** An existing target's values, for its edit form. Its period is shown as dates of its own. */
export const valuesOf = (target: WsTarget): TargetValues => ({
  metricName: target.metricName,
  unit: target.unit,
  direction: target.direction,
  aggregation: target.aggregation,
  cadence: target.cadence,
  period: 'custom',
  periodLabel: target.periodLabel,
  periodFrom: target.periodFrom,
  periodTo: target.periodTo,
  targetValue: target.targetValue / 1000,
  goal: target.goal?.id ?? NO_GOAL,
});

export type TargetErrors = Partial<Record<'metric' | 'target' | 'label' | 'dates' | 'exists' | 'goal', string>>;

/** What is wrong with the values, by field; empty when they can be sent. */
export function checkValues(values: TargetValues): TargetErrors {
  const errors: TargetErrors = {};
  const metric = values.metricName.trim();
  if (metric === '' || metric.length > 120) errors.metric = TARGETS.form.errors.metric;
  if (values.targetValue === null || !(values.targetValue > 0) || values.targetValue > MAX_TARGET_UNITS) errors.target = TARGETS.form.errors.target;
  const label = values.periodLabel.trim();
  if (label === '' || label.length > 40) errors.label = TARGETS.form.errors.label;
  if (!periodIsValid(values.periodFrom, values.periodTo)) errors.dates = TARGETS.form.errors.dates;
  return errors;
}

/** The API's body for values that have passed `checkValues` (so the target is a number). */
export const bodyOf = (values: TargetValues & { targetValue: number }): WsTargetUpdate => ({
  metricName: values.metricName.trim(),
  unit: values.unit,
  direction: values.direction,
  aggregation: values.aggregation,
  cadence: values.cadence,
  periodLabel: values.periodLabel.trim(),
  periodFrom: values.periodFrom,
  periodTo: values.periodTo,
  targetValue: toThousandths(values.targetValue),
  objectiveId: values.goal === NO_GOAL ? null : values.goal,
});
