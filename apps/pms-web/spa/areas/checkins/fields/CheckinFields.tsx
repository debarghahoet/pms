// SCR-04's fields, in 09 §10.3's tab order: the date held, the content questions, the carried items' three-way
// choices, the new items, then the concern. The editor and the amend share them; an amend changes the answers only,
// so it lists the version's items as they are and adds none (B-08).
import { DateInput, Radio, RadioGroup, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { EDITOR, RECORD } from '../copy.ts';
import { errorProps } from '../form.ts';
import { ItemList } from '../components/ItemList.tsx';
import type { StepPart } from '../../_kit/useSteps.ts';
import { FIELD_IDS, ownerName } from '../model.ts';
import { CarriedItems } from './CarriedItems.tsx';
import { ContentField } from './ContentField.tsx';
import { NewItems } from './NewItems.tsx';
import styles from './fields.module.css';
import { type CheckinFieldsProps, length } from './types.ts';

export type { CheckinFieldsProps } from './types.ts';

/** The concern question: Yes or No, with the note that Yes reveals. */
function ConcernField({ model, values, onChange, errors }: CheckinFieldsProps): ReactNode {
  const concern = model.concern;
  if (concern === null) return null;
  return (
    <RadioGroup
      label={concern.label}
      description={EDITOR.concernHelp}
      layout="inline"
      value={values.concern.raised ? 'yes' : 'no'}
      onChange={(value) => onChange({ concern: { ...values.concern, raised: value === 'yes' } })}
      reveal={{
        when: 'yes',
        label: EDITOR.concernNote,
        field: (
          <TextField
            id={FIELD_IDS.concernNote(concern.id)}
            label={EDITOR.concernNote}
            description={EDITOR.count(length(values.concern.note), concern.noteMaxChars)}
            value={values.concern.note}
            onChange={(note) => onChange({ concern: { ...values.concern, note } })}
            {...errorProps(errors, FIELD_IDS.concernNote(concern.id))}
          />
        ),
      }}
    >
      <Radio value="no">{EDITOR.concernNo}</Radio>
      <Radio value="yes">{EDITOR.concernYes}</Radio>
    </RadioGroup>
  );
}

/** The date held: asked first, in the first part. */
function DateField({ model, values, onChange, errors, today }: CheckinFieldsProps): ReactNode {
  return (
    <DateInput
      id={FIELD_IDS.date}
      label={EDITOR.dateLabel(model.date?.label ?? EDITOR.defaultDateLabel)}
      max={today}
      description={EDITOR.dateDescription}
      value={values.recordOn}
      onChange={(recordOn) => onChange({ recordOn })}
      {...errorProps(errors, FIELD_IDS.date)}
    />
  );
}

/**
 * The check-in as parts, one shown at a time (the kit's FormSteps): each content question, then the action items, then the concern.
 * The date goes first, in the first part. An amend lists the version's items as they are, and adds none. `extra` is a last part of the
 * caller's own (the amend's reason).
 */
export function checkinParts(props: CheckinFieldsProps, extra: readonly StepPart[] = []): StepPart[] {
  const { model, values, record, me, amend = false } = props;
  const parts: StepPart[] = model.content.map((question) => ({
    id: question.id,
    label: question.label,
    owns: (fieldId) => fieldId === FIELD_IDS.text(question.id) || fieldId.startsWith(`${FIELD_IDS.text(question.id)}-`),
    content: <ContentField question={question} {...props} />,
  }));
  if (model.actionItems !== null) {
    parts.push({
      id: 'items',
      label: RECORD.actions,
      owns: (fieldId) => fieldId.startsWith('checkin-new-item-'),
      content: amend ? (
        <section className={styles.group}>
          <h2 className={checkins.sectionTitle}>{RECORD.actions}</h2>
          <ItemList items={values.existing.map(({ item, state }) => ({ ...item, state }))} owner={(item) => ownerName(item.owner, record, me)} />
        </section>
      ) : (
        <>
          <CarriedItems {...props} />
          <NewItems {...props} max={model.actionItems.maxItems} />
        </>
      ),
    });
  }
  const concern = model.concern;
  if (concern !== null) {
    const content = <ConcernField {...props} />;
    parts.push({ id: 'concern', label: EDITOR.concernPart, owns: (fieldId) => fieldId === FIELD_IDS.concernNote(concern.id), content });
  }
  const first = parts[0];
  const dateField = <DateField {...props} />;
  const onDate = (fieldId: string): boolean => fieldId === FIELD_IDS.date;
  const withDate: StepPart[] =
    first === undefined
      ? [{ id: 'date', label: EDITOR.datePart, owns: onDate, content: dateField }]
      : [
          {
            ...first,
            owns: (fieldId) => onDate(fieldId) || first.owns(fieldId),
            content: (
              <>
                {dateField}
                {first.content}
              </>
            ),
          },
          ...parts.slice(1),
        ];
  return [...withDate, ...extra];
}
