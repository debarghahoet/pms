import { type ReactElement, type ReactNode, useSyncExternalStore } from 'react';
import { Dialog, DialogTrigger, Group } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import styles from './Toolbar.module.css';

export interface ToolbarProps {
  /** Names the row for assistive technology: what it filters or acts on ("Goal filters"). */
  'aria-label': string;
  /** The start slot: the view switch (tabs or a segmented control). */
  start?: ReactNode;
  /** The end slot: the filters and search, in reading order. Never an action button: the page header holds the page's actions. Below 600 px it sits behind one "Filters" button. */
  end?: ReactNode;
  /** The words of the phone's one button. "Filters" by default. */
  filtersLabel?: string;
  /** How many filters are set; shown after the words on the phone's button ("Filters · 2"). Left out or 0: just the words. */
  filtersSet?: number;
  /** More start-slot content, after `start`: for writing the filters as children. */
  children?: ReactNode;
  className?: string;
}

/** Below this width the toolbar's end slot (the filters) is one button. */
export const TOOLBAR_PHONE_QUERY = '(width < 600px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(TOOLBAR_PHONE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
const onPhone = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(TOOLBAR_PHONE_QUERY).matches;

/**
 * The row above a list: the view switch at the start, the filters and search at the end. Controls sit 8 apart inside a slot and the two
 * slots 16 apart (DESIGN.md's toolbar ladder). From 600 px the controls wrap if they must. Below 600 px it is always one row: the end slot
 * collapses behind one "Filters" button that opens the filters in a popover (the controls are not drawn twice, so each keeps its state while
 * the popover is shut only if the caller holds it; filters are controlled, as everywhere in the kit). Controls align on their bottom edge,
 * so a labelled field and a button share a baseline row.
 *
 * It is a named group, not an ARIA toolbar: that pattern takes the arrow keys for moving between
 * controls, which a search field or a select in the row needs for itself, so every control here
 * stays an ordinary tab stop.
 */
export function Toolbar({ start, end, children, className, filtersLabel = 'Filters', filtersSet = 0, ...props }: ToolbarProps): ReactElement {
  const hasStart = start !== undefined || children !== undefined;
  const phone = useSyncExternalStore(subscribe, onPhone, () => false);
  return (
    <Group aria-label={props['aria-label']} className={cx(styles.root, className)} data-component="toolbar">
      {hasStart ? <div className={styles.slot} data-slot="start">{start}{children}</div> : null}
      {end !== undefined && phone ? (
        <div className={styles.slot} data-slot="end" data-collapsed="">
          <DialogTrigger>
            <Button size="md">
              <span className={styles.trigger}>
                {filtersSet > 0 ? `${filtersLabel} · ${filtersSet}` : filtersLabel}
                <Icon name="chevron" direction="down" />
              </span>
            </Button>
            <Popover placement="bottom end" className={cx(styles.popover)}>
              <Dialog aria-label={filtersLabel} className={cx(styles.filters)}>{end}</Dialog>
            </Popover>
          </DialogTrigger>
        </div>
      ) : end !== undefined ? (
        <div className={styles.slot} data-slot="end">{end}</div>
      ) : null}
    </Group>
  );
}
