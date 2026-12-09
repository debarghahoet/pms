// Whom a new request is about. A manager chooses anyone; someone who manages nobody may ask only about themselves, so
// that is said in words instead of offering everyone.
import type { ReactNode } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { Block } from '../common/Block.tsx';
import { fieldError } from '../common/fields.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';

export interface SubjectFieldProps {
  /** A manager chooses; anyone else is fixed to themselves. */
  choosable: boolean;
  subject: PickedPerson | null;
  /** The signed-in person, shown when the subject is fixed. */
  me: PickedPerson;
  error: string | undefined;
  onChange: (person: PickedPerson | null) => void;
}

export function SubjectField({ choosable, subject, me, error, onChange }: SubjectFieldProps): ReactNode {
  if (choosable) return <PersonPicker label={FEEDBACK.newRequest.about} value={subject} onChange={onChange} isRequired {...fieldError(error)} />;
  return (
    <Block title={FEEDBACK.newRequest.about}>
      <PersonCell person={me} />
      <p className={text.muted}>{FEEDBACK.newRequest.aboutYouHelp}</p>
    </Block>
  );
}
