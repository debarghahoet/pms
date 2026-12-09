// The four lists under the tabs: To give, About me, Requested and Given. Each is a DataTable with a designed empty
// state, every row opens the request in the drawer over the page (`?request=`), and every list is bounded by the API.
import type { WsFeedbackAboutMe, WsFeedbackGivenEntry, WsFeedbackOverview, WsFeedbackRequested, WsFeedbackToGive } from '@pms/contracts/api';
import { Button, DataTable, type DataTableColumn, EmptyState, Link, ProgressBar, StatusChip } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { formatDate, formatDateTime, istDateOf } from '../../format.ts';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { FEEDBACK } from './copy.ts';
import { type FeedbackTab, StatusFilter } from './frame.tsx';
import styles from './feedback.module.css';
import { dueText, PersonCell, RequestStateChip, ReviewerStateChip } from './parts.tsx';

const feedbackApi = getRouteApi('/signed-in/feedback');

/** The empty panel is as tall as the skeleton's table: its header and five rows of 48, in the kit's 40 px rows. */
const EMPTY_ROWS = 7;

/** A request's address on this page: the tab and filter stay, so Back from the drawer lands where the person was. */
const hrefFor = (tab: FeedbackTab, id: string, status?: string): string => `/feedback?tab=${tab}${status ? `&status=${status}` : ''}&request=${id}`;

function EmptyPanel({ title, body, action, onAction, disabled }: { title: string; body: string; action: string; onAction: () => void; disabled: boolean }): ReactNode {
  return (
    <EmptyState title={title} reserveRows={EMPTY_ROWS} action={<Button variant="primary" {...viewOnlyProps(disabled)} onPress={onAction}>{action}</Button>}>
      {body}
    </EmptyState>
  );
}

/** What the reviewer may do next on a request: answer it, change the answers, or answer after declining. */
function answerLabel(row: WsFeedbackToGive): string | null {
  if (row.requestState !== 'open') return null;
  return row.state === 'pending' ? FEEDBACK.table.answer : row.state === 'submitted' ? FEEDBACK.table.edit : FEEDBACK.table.answerAgain;
}

function GiveList({ rows }: { rows: readonly WsFeedbackToGive[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackToGive>[] = [
    { id: 'about', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'role', header: FEEDBACK.table.role, cell: (row) => FEEDBACK.relationship[row.relationship] },
    { id: 'due', header: FEEDBACK.table.due, cell: (row) => dueText(row.dueOn) },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <ReviewerStateChip state={row.state} requestState={row.requestState} dueOn={row.dueOn} /> },
    {
      id: 'act',
      header: FEEDBACK.table.open,
      hideHeader: true,
      align: 'end',
      cell: (row) => {
        const label = answerLabel(row);
        return label === null || viewOnly ? null : (
          <Link variant="standalone" href={`/feedback/respond/${row.requestId}`}>
            {label}
          </Link>
        );
      },
    },
  ];
  return (
    <DataTable
      caption={FEEDBACK.table.give}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.requestId}
      rowHref={(row) => hrefFor('give', row.requestId)}
      density="control"
      empty={<EmptyPanel {...FEEDBACK.empty.give} onAction={() => compose.open('feedback')} disabled={viewOnly} />}
    />
  );
}

function AboutList({ rows }: { rows: readonly WsFeedbackAboutMe[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackAboutMe>[] = [
    { id: 'from', header: FEEDBACK.table.from, cell: (row) => <PersonCell person={row.requestedBy} /> },
    { id: 'type', header: FEEDBACK.table.type, cell: (row) => FEEDBACK.status.kind[row.kind] },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <RequestStateChip state={row.state} /> },
    { id: 'when', header: FEEDBACK.table.released, cell: (row) => (row.releasedAt === null ? FEEDBACK.table.notReleased : formatDate(istDateOf(row.releasedAt), { dense: true })) },
  ];
  return (
    <DataTable
      caption={FEEDBACK.table.about}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => hrefFor('about', row.id)}
      density="control"
      empty={<EmptyPanel {...FEEDBACK.empty.about} onAction={() => compose.open('request')} disabled={viewOnly} />}
    />
  );
}

function RequestedList({ rows, status }: { rows: readonly WsFeedbackRequested[]; status: 'open' | 'closed' | 'released' | undefined }): ReactNode {
  const navigate = feedbackApi.useNavigate();
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const shown = status === undefined ? rows : rows.filter((row) => row.state === status);
  const columns: DataTableColumn<WsFeedbackRequested>[] = [
    { id: 'about', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'by', header: FEEDBACK.table.from, cell: (row) => (row.kind === 'given' ? `${row.requestedBy.displayName} (${FEEDBACK.status.kind.given.toLowerCase()})` : row.requestedBy.displayName) },
    { id: 'due', header: FEEDBACK.table.due, cell: (row) => dueText(row.dueOn) },
    {
      id: 'responses',
      header: FEEDBACK.table.responses,
      cell: (row) =>
        row.kind === 'given' ? null : (
          <ProgressBar
            label={FEEDBACK.table.responses}
            hideLabel
            size="sm"
            value={row.invited === 0 ? 0 : (row.submitted / row.invited) * 100}
            valueText={FEEDBACK.table.responsesText(row.submitted, row.invited)}
          />
        ),
    },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <RequestStateChip state={row.state} /> },
  ];
  const setStatus = (key: string): void =>
    void navigate({ search: (prev) => ({ ...prev, status: key === 'open' || key === 'closed' || key === 'released' ? key : undefined, request: undefined }) });
  return (
    <div className={styles.listStack}>
      <StatusFilter count={shown.length} />
      <DataTable
        caption={FEEDBACK.table.requested}
        columns={columns}
        rows={shown}
        rowKey={(row) => row.id}
        rowHref={(row) => hrefFor('requested', row.id, status)}
        density="control"
        empty={
          status !== undefined && rows.length > 0 ? (
            <EmptyState title={FEEDBACK.empty.filtered.title} reserveRows={EMPTY_ROWS} action={<Button variant="primary" onPress={() => setStatus('all')}>{FEEDBACK.empty.filtered.action}</Button>}>
              {FEEDBACK.empty.filtered.body}
            </EmptyState>
          ) : (
            <EmptyPanel {...FEEDBACK.empty.requested} onAction={() => compose.open('request')} disabled={viewOnly} />
          )
        }
      />
    </div>
  );
}

function GivenList({ rows }: { rows: readonly WsFeedbackGivenEntry[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackGivenEntry>[] = [
    { id: 'to', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    {
      id: 'sharing',
      header: FEEDBACK.table.sharing,
      cell: (row) => <StatusChip icon={row.sharedWithManager ? 'eye' : 'dash'}>{row.sharedWithManager ? FEEDBACK.status.shared : FEEDBACK.status.notShared}</StatusChip>,
    },
    { id: 'when', header: FEEDBACK.table.when, cell: (row) => formatDateTime(row.givenAt) },
  ];
  return (
    <DataTable
      caption={FEEDBACK.table.given}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => hrefFor('given', row.id)}
      density="control"
      empty={<EmptyPanel {...FEEDBACK.empty.given} onAction={() => compose.open('feedback')} disabled={viewOnly} />}
    />
  );
}

/** The selected tab's panel. */
export function TabPanel({ tab, overview }: { tab: FeedbackTab; overview: WsFeedbackOverview }): ReactNode {
  const search = feedbackApi.useSearch();
  // keyed by tab, so a switch lands as a new region (the kit's rise runs once, when the list is added)
  return (
    <div key={tab} className="motion-rise">
      {tab === 'give' ? <GiveList rows={overview.toGive} /> : null}
      {tab === 'about' ? <AboutList rows={overview.aboutMe} /> : null}
      {tab === 'requested' ? <RequestedList rows={overview.requested} status={search.status} /> : null}
      {tab === 'given' ? <GivenList rows={overview.given} /> : null}
    </div>
  );
}

