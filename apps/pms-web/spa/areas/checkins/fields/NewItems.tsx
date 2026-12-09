// New items: text, owner (the employee by default) and an optional due date; up to the form's `maxItems` (09 SCR-04).
// Adding one moves focus to its text; removing one, to "Add action item".
import { Button, DateInput, Radio, RadioGroup, TextField } from '@pms/ui';
import { type ReactNode, useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import checkins from '../checkins.module.css';
import { EDITOR } from '../copy.ts';
import { errorProps, focusField } from '../form.ts';
import { FIELD_IDS, ITEM_TEXT_MAX, type ItemOwner, type NewItem } from '../model.ts';
import styles from './fields.module.css';
import { type CheckinFieldsProps, length } from './types.ts';

export function NewItems({ values, onChange, errors, record, max }: CheckinFieldsProps & { max: number }): ReactNode {
  const add = useRef<HTMLButtonElement>(null);
  const keys = useRef(0);
  const fullId = useId();
  const full = values.added.length >= max;
  const owners = [
    ['self', record.subject.displayName],
    ['manager', (record.onBehalfOf ?? record.author).displayName],
  ] as const;

  const update = (key: string, patch: Partial<NewItem>) =>
    onChange({ added: values.added.map((item) => (item.key === key ? { ...item, ...patch } : item)) });

  return (
    <section className={styles.group}>
      <h2 className={checkins.sectionTitle}>{EDITOR.newHeading}</h2>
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
          <div className={checkins.row}>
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
      <div className={checkins.row}>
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
          <p id={fullId} className={checkins.muted}>
            {EDITOR.itemsFull(max)}
          </p>
        ) : null}
      </div>
    </section>
  );
}
