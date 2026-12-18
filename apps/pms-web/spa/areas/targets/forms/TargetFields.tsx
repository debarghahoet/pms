// The target form's two groups of fields: what is measured, and when and how it is counted. The create drawer shows them one
// step each; a target's edit form shows both.
import { DateInput, InlineMessage, NumberField, TextField } from '@pms/ui';
import type { WsTarget, WsTargetUnit } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { Choice, type Option } from '../components/Choice.tsx';
import { TARGETS } from '../copy.ts';
import { FieldPair } from './FormStack.tsx';
import { GoalField } from './GoalField.tsx';
import type { TargetValues } from './targetValues.ts';
import { unitSuffix } from './unit.ts';
import type { GoalChoices } from './useGoalChoices.ts';
import type { TargetForm } from './useTargetForm.ts';

const UNITS: readonly Option<WsTargetUnit>[] = [
  { id: 'number', name: TARGETS.unit.number },
  { id: 'currency', name: TARGETS.unit.currency },
  { id: 'percent', name: TARGETS.unit.percent },
];
const DIRECTIONS: readonly Option<WsTarget['direction']>[] = [
  { id: 'higher', name: TARGETS.direction.higher },
  { id: 'lower', name: TARGETS.direction.lower },
];
const AGGREGATIONS: readonly Option<WsTarget['aggregation']>[] = [
  { id: 'sum', name: TARGETS.aggregation.sum },
  { id: 'average', name: TARGETS.aggregation.average },
  { id: 'latest', name: TARGETS.aggregation.latest },
];
const CADENCES: readonly Option<WsTarget['cadence']>[] = [
  { id: 'daily', name: TARGETS.cadence.daily },
  { id: 'weekly', name: TARGETS.cadence.weekly },
  { id: 'monthly', name: TARGETS.cadence.monthly },
];
const PERIODS: readonly Option<TargetValues['period']>[] = [
  { id: 'month', name: TARGETS.form.periods.month },
  { id: 'nextMonth', name: TARGETS.form.periods.nextMonth },
  { id: 'quarter', name: TARGETS.form.periods.quarter },
  { id: 'custom', name: TARGETS.form.periods.custom },
];

/** The metric, its unit and target value, which direction is better and how entries are combined. */
export function TargetWhatFields({ form }: { form: TargetForm }): ReactNode {
  const { values, errors, set } = form;
  return (
    <>
      <TextField label={TARGETS.form.metric} description={TARGETS.form.metricHelp} value={values.metricName} onChange={(value) => set('metricName', value)} isRequired {...(errors.metric ? { errorMessage: errors.metric } : {})} />
      <FieldPair>
        <Choice label={TARGETS.form.unit} value={values.unit} onChange={(value) => set('unit', value)} options={UNITS} />
        <NumberField
          label={TARGETS.form.target}
          value={values.targetValue}
          onChange={(value) => set('targetValue', value)}
          min={0}
          step={0.01}
          isRequired
          {...unitSuffix(values.unit)}
          {...(errors.target ? { errorMessage: errors.target } : {})}
        />
      </FieldPair>
      <FieldPair>
        <Choice label={TARGETS.form.direction} value={values.direction} onChange={(value) => set('direction', value)} options={DIRECTIONS} />
        <Choice label={TARGETS.form.aggregation} value={values.aggregation} onChange={(value) => set('aggregation', value)} options={AGGREGATIONS} />
      </FieldPair>
    </>
  );
}

/** How often entries are due and the period: a preset, or dates of the person's own. Refusals that name no field show here. */
export function TargetWhenFields({ form, goals }: { form: TargetForm; goals: GoalChoices }): ReactNode {
  const { values, errors, set } = form;
  return (
    <>
      <FieldPair>
        <Choice label={TARGETS.form.cadence} value={values.cadence} onChange={(value) => set('cadence', value)} options={CADENCES} />
        <Choice label={TARGETS.form.period} value={values.period} onChange={form.preset} options={PERIODS} />
      </FieldPair>
      {values.period === 'custom' ? (
        <>
          <TextField label={TARGETS.form.periodLabel} value={values.periodLabel} onChange={(value) => set('periodLabel', value)} isRequired {...(errors.label ? { errorMessage: errors.label } : {})} />
          <FieldPair>
            <DateInput label={TARGETS.form.periodFrom} value={values.periodFrom} onChange={(value) => set('periodFrom', value)} isRequired {...(errors.dates ? { errorMessage: errors.dates } : {})} />
            <DateInput label={TARGETS.form.periodTo} value={values.periodTo} onChange={(value) => set('periodTo', value)} isRequired description={TARGETS.form.periodRange} />
          </FieldPair>
        </>
      ) : errors.dates ? (
        <InlineMessage variant="error" live>{errors.dates}</InlineMessage>
      ) : null}
      <GoalField choices={goals} value={values.goal} onChange={(value) => set('goal', value)} errorMessage={errors.goal} />
      {errors.exists ? <InlineMessage variant="error" live>{errors.exists}</InlineMessage> : null}
      {form.message && !errors.exists && !errors.dates && !errors.goal ? <InlineMessage variant="error" live>{form.message}</InlineMessage> : null}
    </>
  );
}
