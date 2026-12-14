// One grade of the scale, in a drawer opened by `?grade=`: its name, what it means, its performance band and expected share,
// and the buttons that move it or take it out. Presentational: the drafts and what a press does are the tab's. The edits go
// straight into the tab's drafts, so closing the drawer keeps them and the header's Save sends them all. A button the tab asks to
// have focus takes it after a move, since the one that was pressed may be gone.
import type { WsReviewBand } from '@pms/contracts/api';
import { Button, Drawer, NumberField, Select, SelectItem, TextArea, TextField } from '@pms/ui';
import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';
import { VisuallyHidden } from 'react-aria-components';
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

/** The part of the drawer that takes focus on request. */
export type GradeFocus = 'up' | 'down' | 'label';

export interface GradeDrawerProps {
  /** The grade being edited, or undefined while the drawer is closed. */
  draft: GradeDraft | undefined;
  /** From 0: the grade's place in the scale, best first. */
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
  onOpenChange: (isOpen: boolean) => void;
}

/** Focuses `ref`'s element when `wanted`, then says it has. */
function useFocusWhen(wanted: boolean, ref: RefObject<HTMLElement | null>, onFocused: () => void): void {
  useEffect(() => {
    if (!wanted) return;
    ref.current?.focus();
    onFocused();
  }, [wanted, ref, onFocused]);
}

export function GradeDrawer({ draft, index, total, canRemove, errors, focus, onFocused, onChange, onMove, onRemove, onOpenChange }: GradeDrawerProps): ReactNode {
  const name = draft === undefined ? G.title : draft.label.trim() === '' ? G.gradeN(index + 1) : draft.label.trim();
  const edgeId = useId();
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  useFocusWhen(focus === 'up', upRef, onFocused);
  useFocusWhen(focus === 'down', downRef, onFocused);
  useFocusWhen(focus === 'label', labelRef, onFocused);
  return (
    <Drawer
      title={name}
      description={draft === undefined ? undefined : G.place(index + 1, total)}
      size="md"
      isOpen={draft !== undefined}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button variant="primary" slot="close">
            {G.done}
          </Button>
          {canRemove && draft !== undefined ? (
            <Button variant="quiet" aria-label={G.removeFor(name)} onPress={onRemove}>
              {G.remove}
            </Button>
          ) : null}
        </>
      }
    >
      {draft === undefined ? null : (
        <div className={styles.fields}>
          <TextField ref={labelRef} label={G.fields.label} description={requiredHelp()} value={draft.label} onChange={(label) => onChange({ label })} isRequired {...fieldError(errors.label)} />
          <TextArea label={G.fields.description} value={draft.description} onChange={(description) => onChange({ description })} {...fieldError(errors.description)} />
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
          <ButtonRow>
            {/* both are always there, held with their reason at the ends: Move down never jumps to Move up's place as the grade changes */}
            <VisuallyHidden elementType="span" id={`${edgeId}-first`}>
              {G.firstGrade}
            </VisuallyHidden>
            <VisuallyHidden elementType="span" id={`${edgeId}-last`}>
              {G.lastGrade}
            </VisuallyHidden>
            <Button ref={upRef} size="sm" aria-label={G.upFor(name)} onPress={() => onMove(-1)} {...(index === 0 ? { disabledReasonId: `${edgeId}-first` } : {})}>
              {G.up}
            </Button>
            <Button ref={downRef} size="sm" aria-label={G.downFor(name)} onPress={() => onMove(1)} {...(index === total - 1 ? { disabledReasonId: `${edgeId}-last` } : {})}>
              {G.down}
            </Button>
          </ButtonRow>
        </div>
      )}
    </Drawer>
  );
}
