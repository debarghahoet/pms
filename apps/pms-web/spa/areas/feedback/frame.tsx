// The feedback page's frame, shared by the page and its skeleton so both have the same boxes: the header with its
// actions, the few figures that matter, and the tabs. In the eager bundle (./area.ts imports the skeleton).
import type { WsFeedbackOverview } from '@pms/contracts/api';
import { Button, DataTable, Link, Select, SelectItem, SKELETON_ROWS, SkeletonBar, type TabItem, Tabs, Toolbar } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { CardGrid, Page } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { FEEDBACK } from './copy.ts';
import styles from './feedback.module.css';
import { addDaysTo, isOverdue } from './parts.tsx';

export type FeedbackTab = 'give' | 'about' | 'requested' | 'given';
export const TABS: readonly FeedbackTab[] = ['give', 'about', 'requested', 'given'];

const feedbackApi = getRouteApi('/signed-in/feedback');

/** The page's figures, counted from the lists it already read. */
export interface Figures {
  toGive: number;
  dueSoon: number;
  overdue: number;
  aboutReleased: number;
  inProgress: number;
  responsesIn: number;
  /** How many reviewers the open requests asked, for the share that has answered. */
  invitedIn: number;
  counts: Record<FeedbackTab, number>;
}

export function figuresOf(overview: WsFeedbackOverview, today: string = istToday()): Figures {
  const owed = overview.toGive.filter((row) => row.state === 'pending' && row.requestState === 'open');
  const week = addDaysTo(today, 7);
  const open = overview.requested.filter((row) => row.kind === 'request' && row.state !== 'released');
  return {
    toGive: owed.length,
    dueSoon: owed.filter((row) => row.dueOn !== null && row.dueOn >= today && row.dueOn <= week).length,
    overdue: owed.filter((row) => isOverdue(row.dueOn, today)).length,
    aboutReleased: overview.aboutMe.filter((row) => row.state === 'released').length,
    inProgress: open.length,
    responsesIn: open.reduce((total, row) => total + row.submitted, 0),
    invitedIn: open.reduce((total, row) => total + row.invited, 0),
    counts: { give: owed.length, about: overview.aboutMe.length, requested: overview.requested.length, given: overview.given.length },
  };
}

/** Whether the signed-in person manages anyone or is an admin: the Requested tab is theirs. */
export function useFeedbackRoles(): { manager: boolean; admin: boolean } {
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  return { admin, manager: admin || session.capabilities.includes('workspace.manager') };
}

const tabHref = (tab: FeedbackTab): string => `/feedback?tab=${tab}`;

function Tiles({ figures, manager }: { figures: Figures | null; manager: boolean }): ReactNode {
  const f = figures;
  const loading = f === null;
  return (
    <CardGrid columns={manager ? 4 : 3} dense>
      <Kpi
        label={FEEDBACK.tiles.toGive}
        value={f?.toGive ?? 0}
        loading={loading}
        tone={f !== null && f.dueSoon > 0 ? 'warning' : 'neutral'}
        helper={f ? FEEDBACK.tiles.dueSoon(f.dueSoon) : ''}
        href={tabHref('give')}
        linkText={FEEDBACK.tiles.openGive}
      />
      <Kpi
        label={FEEDBACK.tiles.overdue}
        value={f?.overdue ?? 0}
        loading={loading}
        tone={f !== null && f.overdue > 0 ? 'danger' : 'neutral'}
        helper={f ? (f.overdue > 0 ? FEEDBACK.tiles.overdueSome : FEEDBACK.tiles.overdueNone) : ''}
        href={tabHref('give')}
        linkText={FEEDBACK.tiles.showOverdue}
      />
      <Kpi
        label={FEEDBACK.tiles.about}
        value={f?.counts.about ?? 0}
        loading={loading}
        helper={f ? FEEDBACK.tiles.aboutReady(f.aboutReleased) : ''}
        href={tabHref('about')}
        linkText={FEEDBACK.tiles.openAbout}
      />
      {manager ? (
        <Kpi
          label={FEEDBACK.tiles.requested}
          value={f?.inProgress ?? 0}
          loading={loading}
          meter={{ value: f === null || f.invitedIn === 0 ? 0 : (f.responsesIn / f.invitedIn) * 100, label: FEEDBACK.tiles.requested }}
          helper={f ? FEEDBACK.tiles.requestedIn(f.responsesIn, f.invitedIn) : ''}
          href={`${tabHref('requested')}&status=open`}
          linkText={FEEDBACK.tiles.openRequested}
        />
      ) : null}
    </CardGrid>
  );
}

const STATUSES = [
  { id: 'all', name: FEEDBACK.filter.all },
  { id: 'open', name: FEEDBACK.status.request.open },
  { id: 'closed', name: FEEDBACK.status.request.closed },
  { id: 'released', name: FEEDBACK.status.request.released },
] as const;

/** Requested's filter row: the status in the address, and how many requests it shows (a bar while that is unknown). */
export function StatusFilter({ count }: { count: number | null }): ReactNode {
  const navigate = feedbackApi.useNavigate();
  const search = feedbackApi.useSearch();
  const setStatus = (key: string): void =>
    void navigate({ search: (prev) => ({ ...prev, status: key === 'open' || key === 'closed' || key === 'released' ? key : undefined, request: undefined }) });
  return (
    <Toolbar
      aria-label={FEEDBACK.filter.label}
      start={
        <Select<{ id: string; name: string }> label={FEEDBACK.filter.status} items={STATUSES} value={search.status ?? 'all'} onChange={(key) => setStatus(String(key))}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      }
      end={
        <span className={styles.count} aria-live="polite">
          {count === null ? <SkeletonBar width="100%" /> : FEEDBACK.filter.shown(count)}
        </span>
      }
    />
  );
}

/** The columns each tab's table has, by their headers. The skeleton draws these; lists.tsx has the same columns with data. */
const HEADERS: Record<FeedbackTab, readonly string[]> = {
  give: [FEEDBACK.table.person, FEEDBACK.table.role, FEEDBACK.table.due, FEEDBACK.table.status, FEEDBACK.table.open],
  about: [FEEDBACK.table.from, FEEDBACK.table.type, FEEDBACK.table.status, FEEDBACK.table.released],
  requested: [FEEDBACK.table.person, FEEDBACK.table.from, FEEDBACK.table.due, FEEDBACK.table.responses, FEEDBACK.table.status],
  given: [FEEDBACK.table.person, FEEDBACK.table.sharing, FEEDBACK.table.when],
};
const CAPTIONS: Record<FeedbackTab, string> = { give: FEEDBACK.table.give, about: FEEDBACK.table.about, requested: FEEDBACK.table.requested, given: FEEDBACK.table.given };
const PLACEHOLDER_ROWS = Array.from({ length: SKELETON_ROWS }, (_, index) => index);

/** A tab's panel while the overview loads: its filter row where it has one, and five rows of bars in its columns. */
export function PanelSkeleton({ tab }: { tab: FeedbackTab }): ReactNode {
  const widths = ['55%', '40%', '35%', '45%', '30%'] as const;
  return (
    <div className={styles.listStack}>
      {tab === 'requested' ? <StatusFilter count={null} /> : null}
      <DataTable
        caption={CAPTIONS[tab]}
        columns={(HEADERS[tab] as readonly string[]).map((header, index) => ({
          id: `c${String(index)}`,
          header,
          cell: (row: number) => <SkeletonBar width={widths[(row + index) % widths.length] ?? '40%'} />,
          ...(tab === 'give' && index === 4 ? { hideHeader: true } : {}),
        }))}
        rows={PLACEHOLDER_ROWS}
        rowKey={(row) => String(row)}
        density="control"
      />
    </div>
  );
}

/** The header's actions: Give feedback beside the one primary, New request. Writes are disabled while viewing as someone. */
function HeaderActions(): ReactNode {
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const compose = useSearchOverlay('new');
  return (
    <>
      {admin ? (
        <Link variant="standalone" href="/feedback/settings">
          {FEEDBACK.actions.settings}
        </Link>
      ) : null}
      <Button {...viewOnlyProps(viewOnly)} onPress={() => compose.open('feedback')}>
        {FEEDBACK.actions.give}
      </Button>
      <Button variant="primary" data-tour="feedback.primary" {...viewOnlyProps(viewOnly)} onPress={() => compose.open('request')}>
        {FEEDBACK.actions.newRequest}
      </Button>
    </>
  );
}

export interface FeedbackFrameProps {
  /** Null while it loads: the same boxes with bars where the figures will be. */
  overview: WsFeedbackOverview | null;
  /** Above the figures: a warning that the lists may be out of date. */
  notice?: ReactNode;
  /** The selected tab's panel. */
  panel: (tab: FeedbackTab) => ReactNode;
  /** Page-level overlays, rendered after the tabs. */
  children?: ReactNode;
}

export function FeedbackFrame({ overview, notice, panel, children }: FeedbackFrameProps): ReactNode {
  const { manager } = useFeedbackRoles();
  const search = feedbackApi.useSearch();
  const figures = overview === null ? null : figuresOf(overview);
  const visible = TABS.filter((tab) => tab !== 'requested' || manager);
  const selected = visible.find((tab) => tab === search.tab) ?? 'give';
  const tabs: TabItem[] = visible.map((tab) => ({ id: tab, label: FEEDBACK.tabs[tab], count: figures === null ? null : figures.counts[tab], href: tabHref(tab) }));
  return (
    <Page title={FEEDBACK.title} actions={<HeaderActions />} busy={overview === null}>
      {notice}
      <Tiles figures={figures} manager={manager} />
      <div data-tour="feedback.views">
        <Tabs aria-label={FEEDBACK.tabs.label} tabs={tabs} selectedKey={selected}>
          {() => <div data-tour="feedback.list">{panel(selected)}</div>}
        </Tabs>
      </div>
      {children}
    </Page>
  );
}
