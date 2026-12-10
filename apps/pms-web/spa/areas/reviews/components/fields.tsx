// What the forms and toolbars of several reviews screens share: a refusal beside a form, the grade and potential choices, a
// drawer's titled section, and the two selects above a table. Each was written out two or three times before.
import type { WsGrade, WsReviewPotential } from '@pms/contracts/api';
import { InlineMessage, Radio, RadioGroup } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { REVIEWS } from '../copy.ts';
import styles from './fields.module.css';
import { Note, Stack } from './layout.tsx';

const POTENTIALS: readonly WsReviewPotential[] = ['low', 'medium', 'high'];

/** `{ errorMessage }` for a field with something to say, nothing otherwise (exactOptionalPropertyTypes). */
export const fieldError = (message: string | undefined): { errorMessage?: string } => (message === undefined || message === '' ? {} : { errorMessage: message });

/** A field's help with "Required" first, in words: the kit's labels carry no mark of their own. */
export const requiredHelp = (help?: string): string => (help === undefined || help === '' ? REVIEWS.required : `${REVIEWS.required}. ${help}`);

/** What a refused write says, read out politely where the person is looking; nothing without one. */
export function WriteError({ message }: { message: string | null | undefined }): ReactNode {
  return message ? (
    <InlineMessage variant="error" live>
      {message}
    </InlineMessage>
  ) : null;
}

export interface GradeChoiceProps {
  /** The id the form's error summary moves focus to. */
  id?: string;
  label: string;
  description?: string;
  scale: readonly WsGrade[];
  value: string | null;
  onChange: (key: string) => void;
  errorMessage?: string | undefined;
}

/** The cycle's grades, best first, each with what it means. A choice the person must make: "Required" is said. */
export function GradeChoice({ id, label, description, scale, value, onChange, errorMessage }: GradeChoiceProps): ReactNode {
  return (
    <RadioGroup {...(id === undefined ? {} : { id })} label={label} description={requiredHelp(description)} layout="stacked" value={value ?? ''} onChange={onChange} isRequired {...fieldError(errorMessage)}>
      {scale.map((grade) => (
        <Radio key={grade.key} value={grade.key} description={grade.description}>
          {grade.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}

export interface PotentialChoiceProps {
  id?: string;
  label: string;
  description?: string;
  value: WsReviewPotential | null;
  onChange: (potential: WsReviewPotential | null) => void;
  errorMessage?: string | undefined;
}

/** Low, medium or high potential, on one line. */
export function PotentialChoice({ id, label, description, value, onChange, errorMessage }: PotentialChoiceProps): ReactNode {
  return (
    <RadioGroup
      {...(id === undefined ? {} : { id })}
      label={label}
      description={requiredHelp(description)}
      layout="inline"
      value={value ?? ''}
      onChange={(chosen) => onChange(POTENTIALS.find((potential) => potential === chosen) ?? null)}
      isRequired
      {...fieldError(errorMessage)}
    >
      {POTENTIALS.map((potential) => (
        <Radio key={potential} value={potential}>
          {REVIEWS.potentialShort[potential]}
        </Radio>
      ))}
    </RadioGroup>
  );
}

export interface DrawerSectionProps {
  title: string;
  /** One line of help under the title. */
  note?: string;
  children?: ReactNode;
}

/** A titled part of a drawer: an `<h3>` (the drawer's own title is the `<h2>` above it) named as the section's label. The heading and its note are lines of one item (4); the content sits 16 below them (header to body), its items 12 apart. */
export function DrawerSection({ title, note, children }: DrawerSectionProps): ReactNode {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <Stack gap="body">
        <Stack gap="line">
          <h3 id={titleId} className={styles.heading}>
            {title}
          </h3>
          {note === undefined ? null : <Note>{note}</Note>}
        </Stack>
        {children === undefined ? null : <Stack>{children}</Stack>}
      </Stack>
    </section>
  );
}
