// SCR-04's fields, in 09 §10.3's tab order: the date held, the content questions, the carried items' three-way
// choices, the new items, then the concern. The editor and the amend share them; an amend changes the answers only,
// so it lists the version's items as they are and adds none (B-08).
import { DateInput, Radio, RadioGroup, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { EDITOR, RECORD } from '../copy.ts';
import { errorProps } from '../form.ts';
import { ItemList } from '../components/ItemList.tsx';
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

export function CheckinFields(props: CheckinFieldsProps): ReactNode {
  const { model, values, onChange, errors, record, today, me, amend = false } = props;
  return (
    <>
      <DateInput
        id={FIELD_IDS.date}
        label={EDITOR.dateLabel(model.date?.label ?? EDITOR.defaultDateLabel)}
        max={today}
        description={EDITOR.dateDescription}
        value={values.recordOn}
        onChange={(recordOn) => onChange({ recordOn })}
        {...errorProps(errors, FIELD_IDS.date)}
      />
      {model.content.map((question) => (
        <ContentField key={question.id} question={question} {...props} />
      ))}
      {model.actionItems === null ? null : amend ? (
        <section className={styles.group}>
          <h2 className={checkins.sectionTitle}>{RECORD.actions}</h2>
          <ItemList items={values.existing.map(({ item, state }) => ({ ...item, state }))} owner={(item) => ownerName(item.owner, record, me)} />
        </section>
      ) : (
        <>
          <CarriedItems {...props} />
          <NewItems {...props} max={model.actionItems.maxItems} />
        </>
      )}
      <ConcernField {...props} />
    </>
  );
}
