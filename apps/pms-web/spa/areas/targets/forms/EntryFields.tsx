import { DateInput, InlineMessage, NumberField, TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { Choice } from '../components/Choice.tsx';
import { Muted } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { FormStack } from './FormStack.tsx';
import { unitSuffix } from './unit.ts';
import type { EntryForm } from './useEntryForm.ts';

/** The entry form's fields: a target to choose when there are several, the date, the value and an optional note. */
export function EntryFields({ form }: { form: EntryForm }): ReactNode {
  const { target, errors } = form;
  return (
    <FormStack>
      <Muted>{TARGETS.entry.requiredNote}</Muted>
      {form.targets.length > 1 ? (
        <Choice
          label={TARGETS.entry.target}
          value={target?.id ?? ''}
          options={form.targets.map((candidate) => ({ id: candidate.id, name: TARGETS.entry.description(candidate.metricName, candidate.periodLabel) }))}
          onChange={form.pick}
        />
      ) : null}
      {target ? (
        <>
          <DateInput
            label={TARGETS.entry.date}
            value={form.date}
            onChange={form.setDate}
            min={target.periodFrom}
            max={form.latest}
            isRequired
            description={TARGETS.entry.dateRange(formatDate(target.periodFrom), formatDate(form.latest))}
            {...(errors.date ? { errorMessage: errors.date } : {})}
          />
          <NumberField label={TARGETS.entry.value} value={form.value} onChange={form.setValue} min={0} step={0.01} isRequired {...unitSuffix(target.unit)} {...(errors.value ? { errorMessage: errors.value } : {})} />
          <TextArea label={TARGETS.entry.note} description={TARGETS.entry.noteHelp} value={form.note} onChange={form.setNote} {...(errors.note ? { errorMessage: errors.note } : {})} />
        </>
      ) : null}
      {errors.target ? <InlineMessage variant="error" live>{errors.target}</InlineMessage> : null}
      {form.message ? <InlineMessage variant="error" live>{form.message}</InlineMessage> : null}
    </FormStack>
  );
}
