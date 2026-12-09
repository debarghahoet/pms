// Parts the screens and their skeletons share, so loading stands in the same boxes as the loaded page: the page frame with
// its tabs, the stage and grade chips, a person's cell and a due date. Imported by ./skeleton.tsx, so it stays small.
import type { WsReviewBand, WsReviewState } from '@pms/contracts/api';
import { Avatar, StatusChip, type StatusTone, Tabs } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { Page } from '../../shared/layout.tsx';
import { REVIEWS } from './copy.ts';
import { BAND_TONE, isOverdue, reviewsHref, type ReviewsTab } from './model.ts';
import styles from './reviews.module.css';

const STAGE_TONE: Readonly<Record<WsReviewState, StatusTone>> = {
  draft: 'neutral',
  self_review: 'info',
  manager_review: 'info',
  calibration: 'warning',
  published: 'positive',
  closed: 'neutral',
};

/** A cycle's stage, always in words. */
export function StageChip({ state }: { state: WsReviewState }): ReactNode {
  return <StatusChip tone={STAGE_TONE[state]}>{REVIEWS.stage[state]}</StatusChip>;
}

/** A grade by its label, toned by its performance band when the band is known. */
export function GradeChip({ label, band }: { label: string | null; band?: WsReviewBand | null }): ReactNode {
  if (label === null) return <span className={styles.muted}>{REVIEWS.noGrade}</span>;
  return <StatusChip tone={band === null || band === undefined ? 'neutral' : BAND_TONE[band]}>{label}</StatusChip>;
}

/** A person: an avatar beside their name and a muted line. */
export function PersonCell({ name, line }: { name: string; line?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {line ? <span className={styles.muted}>{line}</span> : null}
      </span>
    </span>
  );
}

/** A due date (YYYY-MM-DD) in words: overdue ones say so, since colour alone would not. */
export function DueText({ due, today, done = false }: { due: string | null; today: string; done?: boolean }): ReactNode {
  if (due === null) return <span className={styles.muted}>{REVIEWS.noDue}</span>;
  const late = !done && isOverdue(due, today);
  const words = formatDate(due, { dense: true, today });
  return <span className={late ? styles.late : undefined}>{late ? REVIEWS.overdue(words) : REVIEWS.due(words)}</span>;
}

export interface ReviewsFrameProps {
  tabs: readonly ReviewsTab[];
  current: ReviewsTab;
  /** The page's one primary action. */
  actions?: ReactNode;
  busy?: boolean;
  children?: ReactNode;
}

/**
 * The page: its header with the one primary action, and the tabs a person has with the current tab's content in the panel.
 * A person with one tab has no tab bar. The tour's `reviews.views` landmark is the tabs (or, with none, the content).
 */
export function ReviewsFrame({ tabs, current, actions, busy = false, children }: ReviewsFrameProps): ReactNode {
  const label = (tab: ReviewsTab): string => REVIEWS.tabs[tab];
  return (
    <Page title={REVIEWS.title} actions={actions} busy={busy}>
      <div data-tour="reviews.views">
        {tabs.length > 1 ? (
          <Tabs aria-label={REVIEWS.tabs.label} selectedKey={current} tabs={tabs.map((tab) => ({ id: tab, label: label(tab), href: reviewsHref({}, { tab }) }))}>
            <div className={styles.panel}>{children}</div>
          </Tabs>
        ) : (
          <div className={styles.panel}>{children}</div>
        )}
      </div>
    </Page>
  );
}
