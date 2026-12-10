// Getting started on the page: the card while a list has something to teach, and the line that brings it back once the
// person has hidden it. Owns the write and the focus: pressing "Hide this list" or "Show it again" removes the button
// that has focus, so focus moves to the control that replaces it (the card's menu button, or "Show it again"). Nothing here is a modal or forced.
import type { WsHomeChecklist, WsHomeChecklistAudience } from '@pms/contracts/api';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTour } from '../../../../shared/tour/index.ts';
import { checklistView } from '../../model.ts';
import { ChecklistCard } from './ChecklistCard.tsx';
import styles from './checklist.module.css';
import { HiddenListNote } from './HiddenListNote.tsx';
import { useChecklistVisibility } from './useChecklistVisibility.ts';

export function GettingStartedSection({ checklists, viewOnly }: { checklists: readonly WsHomeChecklist[]; viewOnly: boolean }): ReactNode {
  const visibility = useChecklistVisibility();
  const { tours, start } = useTour();
  const { shown, hidden } = checklistView(checklists, visibility.hidden);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const showRef = useRef<HTMLButtonElement | null>(null);
  // where focus goes once what was pressed has been replaced; read after the next render, then forgotten
  const focusNext = useRef<'hide' | 'show' | null>(null);
  useEffect(() => {
    const target = focusNext.current === 'hide' ? hostRef.current?.querySelector<HTMLElement>('button[aria-haspopup]') : focusNext.current === 'show' ? showRef.current : null;
    focusNext.current = null;
    target?.focus();
  }, [shown.length]);

  const hide = (audience: WsHomeChecklistAudience): void => {
    focusNext.current = 'show';
    // refused: the card comes back, and focus goes to the button that was pressed
    visibility.set(audience, true, () => {
      focusNext.current = 'hide';
    });
  };
  const showAgain = (): void => {
    focusNext.current = 'hide';
    // refused: the line comes back, and focus goes to its button
    for (const list of hidden) visibility.set(list.audience, false, () => {
      focusNext.current = 'show';
    });
  };

  if (shown.length > 0) {
    return (
      <div ref={hostRef} className={styles.host}>
        <ChecklistCard lists={shown} hasTour={(audience) => tours.some((tour) => tour.id === audience)} onTour={start} onHide={hide} viewOnly={viewOnly} />
      </div>
    );
  }
  return hidden.length === 0 ? null : <HiddenListNote onShow={showAgain} viewOnly={viewOnly} showRef={showRef} />;
}
