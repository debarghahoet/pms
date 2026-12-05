// SCR-04's fields, in 09 §10.3's tab order: the date held, the content questions, the carried items' three-way
// choices, the new items, then the concern. The editor and the amend share them; an amend changes the answers only,
// so it lists the version's items as they are and adds none (B-08). TODO(AG-09 CMP-39, CMP-40): PointerList and
// ActionItemList take these over.
import type { RecordFull } from '@pms/contracts/api';
import { Button, DateInput, Radio, RadioGroup, TextArea, TextField } from '@pms/ui';
import { type ReactNode, useRef } from 'react';
import { flushSync } from 'react-dom';
import { formatDate } from '../../format.ts';
import styles from './checkins.module.css';
import { EDITOR, RECORD } from './copy.ts';
import {
  type CheckinValues,
  type ContentQuestion,
  type EditorModel,
  FIELD_IDS,
  type FieldError,
  ITEM_TEXT_MAX,
  nameFor,
  type ItemOwner,
  type ItemState,
  type NewItem,
  ownerOf,
} from './model.ts';
import { ItemList, errorProps, focusField } from './parts.tsx';

export interface CheckinFieldsProps {
  model: EditorModel;
  values: CheckinValues;
  /** A change to some of the values; the page merges it and saves. */
  onChange: (patch: Partial<CheckinValues>) => void;
  errors: readonly FieldError[];
  record: RecordFull;
  /** IST's date: the latest the date held may be. */
  today: string;
  /** The viewer, for "you". */
  me: string;
  amend?: boolean;
}

/** Characters as people count them, not UTF-16 units (09 §9.4's counter). */
const length = (text: string): number => [...text].length;

const replaceAt = <T,>(list: readonly T[], index: number, value: T): T[] => list.map((item, i) => (i === index ? value : item));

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
          <h2 className={styles.sectionTitle}>{RECORD.actions}</h2>
          <ItemList items={values.existing.map(({ item, state }) => ({ ...item, state }))} owner={(item) => ownerName(item.owner, record, me)} />
        </section>
      ) : (
        <>
          <CarriedItems {...props} />
          <NewItems {...props} max={model.actionItems.maxItems} />
        </>
      )}
      {model.concern === null ? null : (
        <RadioGroup
          label={model.concern.label}
          description={EDITOR.concernHelp}
          layout="inline"
          value={values.concern.raised ? 'yes' : 'no'}
          onChange={(value) => onChange({ concern: { ...values.concern, raised: value === 'yes' } })}
          reveal={{
            when: 'yes',
            label: EDITOR.concernNote,
            field: (
              <TextField
                id={FIELD_IDS.concernNote(model.concern.id)}
                label={EDITOR.concernNote}
                description={EDITOR.count(length(values.concern.note), model.concern.noteMaxChars)}
                value={values.concern.note}
                onChange={(note) => onChange({ concern: { ...values.concern, note } })}
                {...errorProps(errors, FIELD_IDS.concernNote(model.concern.id))}
              />
            ),
          }}
        >
          <Radio value="no">{EDITOR.concernNo}</Radio>
          <Radio value="yes">{EDITOR.concernYes}</Radio>
        </RadioGroup>
      )}
    </>
  );
}

/** "you" for the viewer, else the name (09 §3.6); an item's manager is the one the check-in is recorded for. */
function ownerName(owner: ItemOwner, record: RecordFull, me: string): string {
  const person = ownerOf(owner, record);
  return nameFor(person, me);
}

/** Pointers (2–3 single-line fields, the guidance under the first) or a text question (09 SCR-04, M-02). */
function ContentField({ question, values, onChange, errors }: CheckinFieldsProps & { question: ContentQuestion }): ReactNode {
  if (question.type === 'text') {
    const text = values.texts[question.id] ?? '';
    return (
      <TextArea
        id={FIELD_IDS.text(question.id)}
        label={question.label}
        description={EDITOR.count(length(text), question.maxChars)}
        value={text}
        onChange={(next) => onChange({ texts: { ...values.texts, [question.id]: next } })}
        {...errorProps(errors, FIELD_IDS.text(question.id))}
      />
    );
  }
  const pointers = values.pointers[question.id] ?? [];
  return (
    <fieldset className={styles.group}>
      <legend className={styles.sectionTitle}>{question.label}</legend>
      {pointers.map((pointer, index) => {
        const count = EDITOR.count(length(pointer), question.maxChars);
        return (
          <TextField
            // the fields are fixed in number and never reorder
            key={index}
            id={FIELD_IDS.pointer(question.id, index)}
            label={EDITOR.pointerLabel(index + 1, question.max, index >= question.min)}
            description={index === 0 ? `${EDITOR.pointerGuidance} ${count}` : count}
            value={pointer}
            onChange={(next) => onChange({ pointers: { ...values.pointers, [question.id]: replaceAt(pointers, index, next) } })}
            {...errorProps(errors, FIELD_IDS.pointer(question.id, index))}
          />
        );
      })}
    </fieldset>
  );
}

const CHOICES: readonly ItemState[] = ['done', 'open', 'dropped'];

/** Last time's open items, each closed, kept open (the default) or dropped (T5, 09 W-03). Their text never changes. */
function CarriedItems({ values, onChange, record, me }: CheckinFieldsProps): ReactNode {
  return (
    <section className={styles.group}>
      <h2 className={styles.sectionTitle}>{EDITOR.carriedHeading}</h2>
      {values.existing.length === 0 ? <p className={styles.muted}>{EDITOR.noneCarried}</p> : null}
      {values.existing.map(({ item, state }, index) => (
        <RadioGroup
          key={item.id}
          label={item.text}
          description={EDITOR.itemDue(ownerName(item.owner, record, me), item.dueOn ? formatDate(item.dueOn) : null)}
          layout="inline"
          value={state}
          onChange={(next) => onChange({ existing: replaceAt(values.existing, index, { item, state: next as ItemState }) })}
        >
          {CHOICES.map((choice) => (
            <Radio key={choice} value={choice}>
              {EDITOR.itemChoices[choice]}
            </Radio>
          ))}
        </RadioGroup>
      ))}
    </section>
  );
}

/**
 * New items: text, owner (the employee by default) and an optional due date; up to the form's `maxItems` (09 SCR-04).
 * Adding one moves focus to its text; removing one, to "Add action item".
 */
function NewItems({ values, onChange, errors, record, max }: CheckinFieldsProps & { max: number }): ReactNode {
  const add = useRef<HTMLButtonElement>(null);
  const keys = useRef(0);
  const full = values.added.length >= max;
  const fullId = 'checkin-items-full';
  const owners = [
    ['self', record.subject.displayName],
    ['manager', (record.onBehalfOf ?? record.author).displayName],
  ] as const;

  const update = (key: string, patch: Partial<NewItem>) =>
    onChange({ added: values.added.map((item) => (item.key === key ? { ...item, ...patch } : item)) });

  return (
    <section className={styles.group}>
      <h2 className={styles.sectionTitle}>{EDITOR.newHeading}</h2>
      {values.added.map((item, index) => (
        <fieldset key={item.key} className={styles.newItem}>
          <legend>{EDITOR.newItemLegend(index + 1)}</legend>
          <TextField
            id={FIELD_IDS.added(item.key)}
            label={EDITOR.itemText}
            description={EDITOR.count(length(item.text), ITEM_TEXT_MAX)}
            value={item.text}
            onChange={(text) => update(item.key, { text })}
            {...errorProps(errors, FIELD_IDS.added(item.key))}
          />
          <RadioGroup label={EDITOR.itemOwner} layout="inline" value={item.owner} onChange={(owner) => update(item.key, { owner: owner as ItemOwner })}>
            {owners.map(([value, name]) => (
              <Radio key={value} value={value}>
                {name}
              </Radio>
            ))}
          </RadioGroup>
          <DateInput label={EDITOR.itemDueLabel} description={EDITOR.itemDueDescription} value={item.dueOn} onChange={(dueOn) => update(item.key, { dueOn })} />
          <div className={styles.row}>
            <Button
              variant="quiet"
              onPress={() => {
                flushSync(() => onChange({ added: values.added.filter((other) => other.key !== item.key) }));
                add.current?.focus();
              }}
            >
              {EDITOR.removeItem(index + 1)}
            </Button>
          </div>
        </fieldset>
      ))}
      <div className={styles.row}>
        <Button
          ref={add}
          {...(full ? { disabledReasonId: fullId } : {})}
          onPress={() => {
            keys.current += 1;
            const item: NewItem = { key: `new-${keys.current}`, text: '', owner: 'self', dueOn: '' };
            flushSync(() => onChange({ added: [...values.added, item] }));
            focusField(FIELD_IDS.added(item.key));
          }}
        >
          {EDITOR.addItem}
        </Button>
        {full ? (
          <p id={fullId} className={styles.muted}>
            {EDITOR.itemsFull(max)}
          </p>
        ) : null}
      </div>
    </section>
  );
}
