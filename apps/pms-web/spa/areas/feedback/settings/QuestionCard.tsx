// One default question: its words, how it is answered, whether it must be, and the way to remove it. A group named by
// its own heading (the form's h2s sit under the page's h1).
import type { WsQuestion } from '@pms/contracts/api';
import { Button, Checkbox, Select, SelectItem, TextField } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { fieldError } from '../common/fields.ts';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { fieldId, type Row } from './questions.ts';
import styles from './settings.module.css';

const KINDS = [
  { id: 'rating', name: FEEDBACK.settings.kinds.rating },
  { id: 'text', name: FEEDBACK.settings.kinds.text },
] as const;

export interface QuestionCardProps {
  row: Row;
  /** Its place in the list, from 1. */
  number: number;
  /** A set keeps at least one question, so the last cannot be removed. */
  removable: boolean;
  error: string | undefined;
  onChange: (patch: Partial<WsQuestion>) => void;
  onRemove: () => void;
}

export function QuestionCard({ row, number, removable, error, onChange, onRemove }: QuestionCardProps): ReactNode {
  const headingId = useId();
  return (
    <section className={styles.questionCard} aria-labelledby={headingId}>
      <h2 id={headingId} className={text.groupTitle}>
        {FEEDBACK.settings.question(number)}
      </h2>
      <TextField id={fieldId(row.key)} label={FEEDBACK.settings.text} value={row.text} onChange={(value) => onChange({ text: value })} isRequired {...fieldError(error)} />
      <Select<{ id: string; name: string }> label={FEEDBACK.settings.kind} items={KINDS} value={row.kind} onChange={(key) => onChange({ kind: key === 'text' ? 'text' : 'rating' })}>
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Checkbox label={FEEDBACK.settings.required} isSelected={row.required} onChange={(required) => onChange({ required })} />
      <div className={styles.rowActions}>
        {removable ? (
          <Button size="sm" variant="quiet" aria-label={FEEDBACK.settings.remove(number)} onPress={onRemove}>
            {FEEDBACK.settings.removeLabel}
          </Button>
        ) : (
          <p className={text.muted}>{FEEDBACK.settings.minNeeded}</p>
        )}
      </div>
    </section>
  );
}
