// The check-in screens' small parts: stand-ins for the 12 components AG-09's kit doesn't have yet, each named for the
// one it stands in for and styled to that entry's tokens (./checkins.module.css), and the screens' shared helpers.
// TODO(AG-09 CMP-34, CMP-36, CMP-40): the screens take the kit's StatusChip, VisibleToLine and ActionItemList.
import type { ActionItem } from '@pms/contracts/api';
import { Button, Dialog, type FormError, Icon, type IconName } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import type { ApiError } from '../../apiClient.ts';
import { documentTitle } from '../../routing/titles.ts';
import styles from './checkins.module.css';
import { DIALOGS, ITEM_STATES, RECORD, SUBMITTED_CHIP, VISIBLE_TO } from './copy.ts';
import type { ItemState } from './model.ts';

// The kit's components take a class as a string; to TypeScript a CSS Module's class may be undefined.
const cls = (name: string | undefined): string => name ?? '';

/** Moves focus to a field by its id: a TextField's input, or a RadioGroup's first radio (WCAG 3.3.1). */
export function focusField(id: string): void {
  const node = document.getElementById(id);
  const target = node?.matches('input, textarea, select, button') ? node : node?.querySelector<HTMLElement>('input, textarea, select, button');
  target?.focus();
}

/** A field's error from the last submit, as Field's `errorMessage` (D97: inline, in the submit's frame). */
export function errorProps(errors: readonly FormError[], fieldId: string): { errorMessage?: string } {
  const found = errors.find((error) => error.fieldId === fieldId);
  return found ? { errorMessage: found.message } : {};
}

/** CMP-34 StatusChip, `record` set, "Submitted": shape and word, and 09 §3.5's meaning for screen readers. */
export function SubmittedChip(): ReactNode {
  return (
    <span className={styles.chip} data-component="status-chip">
      <Icon name="filled-circle" size="sm" />
      <span aria-hidden="true">{SUBMITTED_CHIP.word}</span>
      <span className={styles.visuallyHidden}>{SUBMITTED_CHIP.means}</span>
    </span>
  );
}

/** CMP-36 VisibleToLine, `single`: the API's people and a check-in's clauses, wrapped, never cut (09 §3.6). */
export function VisibleToLine({ parts }: { parts: readonly string[] }): ReactNode {
  return (
    <p className={styles.visibleTo} data-component="visible-to-line">
      <Icon name="eye" size="sm" className={cls(styles.visibleToIcon)} />
      <span>
        {VISIBLE_TO.label} {parts.join(' · ')}
      </span>
    </p>
  );
}

const ITEM_ICONS = { done: 'check', open: 'circle', dropped: 'dash' } as const satisfies Record<ItemState, IconName>;

/** CMP-40 ActionItemList's read view (09 W-04): shape, text, then the state, and the owner while it's open. */
export function ItemList({ items, owner }: { items: readonly ActionItem[]; owner: (item: ActionItem) => string }): ReactNode {
  if (items.length === 0) return <p className={styles.muted}>{RECORD.noActions}</p>;
  return (
    <ul className={styles.items}>
      {items.map((item) => (
        <li key={item.id}>
          <Icon name={ITEM_ICONS[item.state]} className={cls(styles.itemIcon)} />
          <span className={styles.plain}>
            {item.text} ({item.state === 'open' ? `${ITEM_STATES.open} · ${owner(item)}` : ITEM_STATES[item.state]})
          </span>
        </li>
      ))}
    </ul>
  );
}

export type Refusal = 'windowClosed' | 'dateOutside' | 'refused';

/**
 * What a write's rejection says (D97: server-only outcomes in a dialog): the window closed, a date the API puts
 * outside it (only it knows the opening), or a refusal the client's checks didn't predict.
 */
export function refusalOf(error: ApiError): Refusal {
  if (error.code === 'WINDOW_CLOSED') return 'windowClosed';
  const fields = (error.details as { fields?: unknown } | null)?.fields;
  if (error.code === 'VALIDATION_FAILED' && Array.isArray(fields) && fields.includes('recordOn')) return 'dateOutside';
  return 'refused';
}

/** The refusal's alert dialog (CMP-16 `conflict`): one action, which closes it; what the person wrote stays. */
export function RefusalDialog({ refusal, onClose }: { refusal: Refusal | null; onClose: () => void }): ReactNode {
  const words = DIALOGS[refusal ?? 'refused'];
  return (
    <Dialog
      variant="conflict"
      title={words.title}
      description={words.body}
      isOpen={refusal !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <Button variant="primary" slot="close" autoFocus>
          {words.close}
        </Button>
      }
    />
  );
}

/**
 * Names an outcome shown in a route's place, after each route render too, as the maintenance page does
 * (../../routing/outcomes.tsx): the route's own title would name the page it couldn't show.
 */
export function useOutcomeTitle(title: string): void {
  const router = useRouter();
  useEffect(() => {
    const name = () => {
      document.title = documentTitle(title);
    };
    name();
    return router.subscribe('onRendered', name);
  }, [router, title]);
}
