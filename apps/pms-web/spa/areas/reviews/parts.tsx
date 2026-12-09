// Parts the screens and their skeletons share, so loading stands in the same boxes as the loaded page: the page frame with
// its tabs, the stage and grade chips, a person's cell and a due date. Imported by ./skeleton.tsx, so it stays small.
import type { WsReviewBand, WsReviewMineItem, WsReviewState, WsReviewTeam } from '@pms/contracts/api';
import { Avatar, type IconName, StatusChip, type StatusTone, Tabs } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { CardGrid, Page } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { REVIEWS } from './copy.ts';
import { BAND_TONE, daysLeft, isOverdue, needsYou, percentOf, reviewHref, reviewsHref, type ReviewsTab } from './model.ts';
import styles from './reviews.module.css';

const STAGE_TONE: Readonly<Record<WsReviewState, StatusTone>> = {
  draft: 'neutral',
  self_review: 'info',
  manager_review: 'info',
  calibration: 'warning',
  published: 'positive',
  closed: 'neutral',
};

const STAGE_ICON = { draft: 'half-circle', self_review: 'circle', manager_review: 'half-circle', calibration: 'filled-circle', published: 'check-circle', closed: 'circle-slash' } as const satisfies Record<WsReviewState, IconName>;

/** A cycle's stage, always in words, with a shape that says how far along it is. */
export function StageChip({ state }: { state: WsReviewState }): ReactNode {
  return (
    <StatusChip tone={STAGE_TONE[state]} icon={STAGE_ICON[state]}>
      {REVIEWS.stage[state]}
    </StatusChip>
  );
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

export interface MineTilesProps {
  /** The person's reviews, the ones that need them first; null while they load. */
  items: readonly WsReviewMineItem[] | null;
  /** A manager's team for the assessments left: null while unread or when it could not be read, undefined for someone who manages nobody. */
  team: WsReviewTeam | null | undefined;
  today: string;
}

/**
 * The figures above My reviews: the stage the person's review is at, when their next step is due, how many reviews wait on
 * them and, for a manager, how many assessments they still owe. Each opens what it counts; they keep their boxes while loading.
 */
export function MineTiles({ items, team, today }: MineTilesProps): ReactNode {
  const loading = items === null;
  const waiting = (items ?? []).filter(needsYou);
  const current = waiting[0] ?? items?.[0];
  const due = current?.next === 'write_self' ? current.selfDueOn : null;
  const toWrite = team?.items.filter((row) => row.canWrite).length ?? 0;
  const direct = team?.items.filter((row) => row.direct) ?? [];
  const written = direct.filter((row) => row.managerSubmitted).length;
  const days = due === null ? null : daysLeft(due, today);
  return (
    <CardGrid columns={team === undefined ? 3 : 4} dense>
      <Kpi
        label={REVIEWS.mine.tiles.stage}
        value={current === undefined ? REVIEWS.mine.tiles.noReview : REVIEWS.stage[current.cycle.state]}
        loading={loading}
        helper={current === undefined ? REVIEWS.mine.tiles.noReviewHelp : current.cycle.name}
        {...(current === undefined ? {} : { href: reviewHref(current.id), linkText: REVIEWS.mine.tiles.openStage })}
      />
      <Kpi
        label={REVIEWS.mine.tiles.due}
        value={days === null ? '–' : REVIEWS.mine.tiles.inDays(days)}
        tone={days !== null && days < 0 ? 'danger' : days !== null && days <= 3 ? 'warning' : 'neutral'}
        loading={loading}
        helper={due === null ? REVIEWS.mine.tiles.nothingDue : REVIEWS.mine.tiles.selfDue(formatDate(due, { dense: true, today }))}
        {...(current === undefined || due === null ? {} : { href: reviewHref(current.id), linkText: REVIEWS.mine.tiles.openDue })}
      />
      <Kpi
        label={REVIEWS.mine.tiles.needsYou}
        value={waiting.length}
        unit={REVIEWS.mine.tiles.ofReviews(items?.length ?? 0)}
        tone={waiting.length > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={waiting.length > 0 ? REVIEWS.mine.tiles.needsYouSome : REVIEWS.mine.tiles.needsYouNone}
        {...(waiting[0] === undefined ? {} : { href: reviewHref(waiting[0].id), linkText: REVIEWS.mine.tiles.openNeeds })}
      />
      {team === undefined ? null : (
        <Kpi
          label={REVIEWS.mine.tiles.team}
          value={team === null ? null : toWrite}
          {...(team === null ? {} : { unit: REVIEWS.team.tiles.ofPeople(direct.length) })}
          tone={toWrite > 0 ? 'warning' : 'neutral'}
          loading={loading}
          meter={{ value: percentOf(written, direct.length), label: REVIEWS.mine.tiles.team }}
          helper={team === null ? REVIEWS.mine.tiles.teamFailed : team.cycle === null ? REVIEWS.mine.tiles.teamNoCycle : REVIEWS.team.tiles.share(percentOf(written, direct.length))}
          href={reviewsHref({}, { tab: 'team', show: 'todo' })}
          linkText={REVIEWS.mine.tiles.openTeam}
        />
      )}
    </CardGrid>
  );
}
