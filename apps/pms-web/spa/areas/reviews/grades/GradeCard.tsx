// One grade of the scale as a card: its name, what it means, its performance band and expected share, and the buttons that
// move it or take it out. Presentational: the drafts and what a press does are the tab's. The buttons say whose they are
// (each card has its own), and a button the tab asks to have focus takes it after a move or a removal, since the one that was
// pressed may be gone.
import type { WsReviewBand } from '@pms/contracts/api';
import { Button, Card, NumberField, Select, SelectItem, TextArea, TextField } from '@pms/ui';
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { fieldError, requiredHelp } from '../components/fields.tsx';
import { ButtonRow } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import styles from './grades.module.css';
import type { GradeDraft } from './gradeDrafts.ts';

const G = REVIEWS.grades;
const BANDS: readonly { id: WsReviewBand; name: string }[] = [
  { id: 'high', name: REVIEWS.band.high },
  { id: 'medium', name: REVIEWS.band.medium },
  { id: 'low', name: REVIEWS.band.low },
];

/** The part of a card that takes focus on request. */
export type GradeFocus = 'up' | 'down' | 'label';

export interface GradeCardProps {
  draft: GradeDraft;
  /** From 0: the card's place in the scale, best first. */
  index: number;
  total: number;
  /** Whether a grade may be taken out (the scale keeps at least two). */
  canRemove: boolean;
  errors: { label?: string | undefined; description?: string | undefined };
  /** The part to give focus to once, or null. */
  focus: GradeFocus | null;
  onFocused: () => void;
  onChange: (patch: Partial<GradeDraft>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** Focuses `ref`'s element when `wanted`, then says it has. */
function useFocusWhen(wanted: boolean, ref: RefObject<HTMLElement | null>, onFocused: () => void): void {
  useEffect(() => {
    if (!wanted) return;
    ref.current?.focus();
    onFocused();
  }, [wanted, ref, onFocused]);
}

export function GradeCard({ draft, index, total, canRemove, errors, focus, onFocused, onChange, onMove, onRemove }: GradeCardProps): ReactNode {
  const name = draft.label.trim() === '' ? G.gradeN(index + 1) : draft.label.trim();
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  useFocusWhen(focus === 'up', upRef, onFocused);
  useFocusWhen(focus === 'down', downRef, onFocused);
  useFocusWhen(focus === 'label', labelRef, onFocused);
  return (
    <Card headingLevel={3} heading={name}>
      <div className={styles.fields}>
        <div className={styles.span}>
          <TextField ref={labelRef} label={G.fields.label} description={requiredHelp()} value={draft.label} onChange={(label) => onChange({ label })} isRequired {...fieldError(errors.label)} />
        </div>
        <div className={styles.span}>
          <TextArea label={G.fields.description} value={draft.description} onChange={(description) => onChange({ description })} {...fieldError(errors.description)} />
        </div>
        <Select<{ id: WsReviewBand; name: string }>
          label={G.fields.band}
          description={G.bandHelp}
          items={BANDS}
          value={draft.band}
          onChange={(key) => onChange({ band: key === 'high' || key === 'low' ? key : 'medium' })}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <NumberField label={G.fields.share} unit="%" min={0} max={100} value={draft.share} onChange={(share) => onChange({ share })} />
        <div className={styles.span}>
          <ButtonRow>
            {index === 0 ? null : (
              <Button ref={upRef} size="sm" aria-label={G.upFor(name)} onPress={() => onMove(-1)}>
                {G.up}
              </Button>
            )}
            {index === total - 1 ? null : (
              <Button ref={downRef} size="sm" aria-label={G.downFor(name)} onPress={() => onMove(1)}>
                {G.down}
              </Button>
            )}
            {canRemove ? (
              <Button size="sm" variant="quiet" aria-label={G.removeFor(name)} onPress={onRemove}>
                {G.remove}
              </Button>
            ) : null}
          </ButtonRow>
        </div>
      </div>
    </Card>
  );
}
