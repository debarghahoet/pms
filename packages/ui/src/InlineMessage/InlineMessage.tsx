import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import '../motion.css';
import styles from './InlineMessage.module.css';

export type InlineMessageVariant = 'info' | 'warning' | 'error' | 'locked' | 'notice';

// Shape and words, never colour alone (UX-09). Error messages take "!" in a circle (11 §9.1 #12) and warnings the
// outlined triangle (#11); a notice is one of 09's page-level "banners", which lead with their words and no icon.
const LOOK: Record<InlineMessageVariant, { tone: 'info' | 'warning' | 'danger'; icon: IconName | null }> = {
  info: { tone: 'info', icon: 'info' },
  warning: { tone: 'warning', icon: 'triangle' },
  error: { tone: 'danger', icon: 'error' },
  locked: { tone: 'info', icon: 'info' },
  notice: { tone: 'info', icon: null },
};

export interface InlineMessageProps {
  /**
   * `info`; `warning` (a guardrail's warning, "Not today"); `error` (403, window closed; network, pause and read-only
   * go to the notice bar instead, D97); `locked` (09 §3.7, UX-20); `notice` (a page-level notice 09 §3.8 doesn't
   * list, such as the old manager's draft on SCR-04, §4.7).
   */
  variant: InlineMessageVariant;
  /** 09 §9.5's pattern: what happened, then what to do. Never a raw error code (UX-33). */
  children: ReactNode;
  /** Buttons such as "Load that version". "Try again" for the network sits in the notice bar (D97). */
  actions?: ReactNode;
  /**
   * It appeared after the person's action, in that action's frame (LS-9): a polite status, so it is read out.
   * Messages known at load render with the page and have no role (LS-1).
   */
  live?: boolean;
  className?: string;
}

/** CMP-32. A message in the content, in its tone's colours, its shape beside the words, and any actions after. */
export function InlineMessage({ variant, children, actions, live = false, className }: InlineMessageProps): ReactElement {
  const { tone, icon } = LOOK[variant];
  return (
    <div
      className={cx(styles.root, className)}
      data-component="inline-message"
      data-variant={variant}
      data-tone={tone}
      {...(live ? { role: 'status', 'data-motion': 'rise' } : {})}
    >
      <div className={styles.message}>
        {icon ? <Icon name={icon} className={cx(styles.icon)} /> : null}
        <div className={styles.words}>{children}</div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
