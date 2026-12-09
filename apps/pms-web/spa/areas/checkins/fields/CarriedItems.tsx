// Last time's open items, each closed, kept open (the default) or dropped (T5, 09 W-03). Their text never changes.
import { Radio, RadioGroup } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { EDITOR } from '../copy.ts';
import { formatDate } from '../../../format.ts';
import { type ItemState, ownerName } from '../model.ts';
import styles from './fields.module.css';
import { type CheckinFieldsProps, replaceAt } from './types.ts';

const CHOICES: readonly ItemState[] = ['done', 'open', 'dropped'];

export function CarriedItems({ values, onChange, record, me }: CheckinFieldsProps): ReactNode {
  return (
    <section className={styles.group}>
      <h2 className={checkins.sectionTitle}>{EDITOR.carriedHeading}</h2>
      {values.existing.length === 0 ? <p className={checkins.muted}>{EDITOR.noneCarried}</p> : null}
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
