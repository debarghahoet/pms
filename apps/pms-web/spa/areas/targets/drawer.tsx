// A target's drawer: its details over the list, opened by `?target=` (and `&do=entry` or `&do=edit` for its forms), so the
// URL opens it, Back closes it, and the list under it is not read again. One overlay does it all: the entry form and the edit
// form take the drawer's body in place, so nothing is ever opened over it but the archive confirmation.
import type { WsTarget } from '@pms/contracts/api';
import { Avatar, Button, DataTable, type DataTableColumn, Drawer, EmptyState, InlineMessage, ProgressBar, SkeletonBar, SummaryList, Timeline } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { formatDate, formatDateTime, istToday } from '../../format.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { viewOnlyProps } from '../../shared/viewAs/index.ts';
import { StatusChips, Standing } from './card.tsx';
import { TARGETS } from './copy.ts';
import { newValues, useEntryForm, useTargetForm, valuesOf } from './forms.tsx';
import { formatValue, takesEntries, type TargetsMode } from './model.ts';
import { detailQuery } from './queries.ts';
import styles from './targets.module.css';

export interface TargetDrawerProps {
  /** The target's id from the URL, or undefined while closed. */
  id: string | undefined;
  mode: TargetsMode | undefined;
  /** The row the list already has for this id: it names the drawer before its own read arrives. */
  summary: WsTarget | undefined;
  viewOnly: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Moves between the details and a form, in the same drawer and the same history entry. */
  onMode: (mode: TargetsMode | undefined) => void;
  onArchive: (target: WsTarget) => void;
}

const SUMMARY_ROWS = [TARGETS.details.person, TARGETS.details.period, TARGETS.details.target, TARGETS.details.direction, TARGETS.details.aggregation, TARGETS.details.cadence, TARGETS.details.setBy] as const;

/**
 * The drawer, started afresh for each opening: what was typed in its forms (and a refusal of them) belongs to that opening
 * of that target, so Escape, the scrim or Back followed by another target's Edit never shows, or saves, the first one's
 * draft. While it slides away it keeps what it showed, so it does not empty first.
 */
export function TargetDrawer(props: TargetDrawerProps): ReactNode {
  const { id } = props;
  // the id last shown, whether it is open, and how many times it has opened: React's way to adjust state while rendering
  const [opening, setOpening] = useState<{ readonly id: string | undefined; readonly open: boolean; readonly count: number }>({ id, open: id !== undefined, count: 0 });
  if (id !== undefined && (!opening.open || id !== opening.id)) setOpening({ id, open: true, count: opening.count + 1 });
  else if (id === undefined && opening.open) setOpening({ id: opening.id, open: false, count: opening.count });
  return <TargetPanel key={opening.count} {...props} shownId={id ?? opening.id} />;
}

function TargetPanel({ id, shownId, mode, summary, viewOnly, onOpenChange, onMode, onArchive }: TargetDrawerProps & { shownId: string | undefined }): ReactNode {
  const { api } = useWorkspace();
  const read = useQuery({ ...detailQuery(api, shownId ?? ''), enabled: shownId !== undefined });
  const detail = read.data;
  const target = detail?.target;

  const backToDetails = (): void => onMode(undefined);
  const entry = useEntryForm(target ? [target] : [], target?.id, backToDetails);
  const edit = useTargetForm('edit', target?.id, target ? valuesOf(target) : newValues(istToday()), backToDetails);
  const busy = entry.isPending || edit.isPending;

  const missing = read.error instanceof ApiError && read.error.kind === 'rejected' && (read.error.code === 'NOT_FOUND' || read.error.code === 'FORBIDDEN');
  const active = target?.state === 'active';
  // what the drawer shows: a form only when the person may use it on this target, the details otherwise, and its title
  // and description follow what is shown, never the URL alone
  const enterable = target !== undefined && detail !== undefined && detail.canEnter && takesEntries(target, istToday());
  const showing: 'entry' | 'edit' | 'details' = mode === 'entry' && enterable ? 'entry' : mode === 'edit' && detail?.canEdit === true && active ? 'edit' : 'details';

  let body: ReactNode;
  let footer: ReactNode = <Button slot="close">{TARGETS.details.close}</Button>;

  if (read.isError && detail === undefined) {
    body = missing ? (
      <InlineMessage variant="info">{TARGETS.details.missing}</InlineMessage>
    ) : (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{TARGETS.tryAgain}</Button>}>
        {TARGETS.details.failed}
      </InlineMessage>
    );
  } else if (detail === undefined || target === undefined) {
    body = <DetailsBody target={null} summary={summary} entries={[]} changes={[]} />;
  } else if (showing === 'entry') {
    body = entry.fields;
    footer = (
      <>
        <Button
          onPress={() => {
            entry.reset();
            backToDetails();
          }}
        >
          {TARGETS.entry.cancel}
        </Button>
        <Button variant="primary" isPending={entry.isPending} pendingLabel={TARGETS.entry.saving} onPress={entry.submit} {...viewOnlyProps(viewOnly)}>
          {TARGETS.entry.save}
        </Button>
      </>
    );
  } else if (showing === 'edit') {
    body = <div className={styles.form}>{edit.fields}</div>;
    footer = (
      <>
        <Button
          onPress={() => {
            edit.reset();
            backToDetails();
          }}
        >
          {TARGETS.form.cancel}
        </Button>
        <Button variant="primary" isPending={edit.isPending} pendingLabel={TARGETS.form.saving} onPress={() => edit.submit()} {...viewOnlyProps(viewOnly)}>
          {TARGETS.form.save}
        </Button>
      </>
    );
  } else {
    body = <DetailsBody target={target} summary={summary} entries={detail.entries} changes={detail.changes} />;
    footer = (
      <>
        <Button slot="close">{TARGETS.details.close}</Button>
        {detail.canEdit && active ? (
          <Button variant="danger" onPress={() => onArchive(target)} {...viewOnlyProps(viewOnly)}>
            {TARGETS.details.archive}
          </Button>
        ) : null}
        {detail.canEdit && active ? (
          <Button
            onPress={() => {
              edit.reset();
              onMode('edit');
            }}
            {...viewOnlyProps(viewOnly)}
          >
            {TARGETS.details.edit}
          </Button>
        ) : null}
        {enterable ? (
          <Button
            variant="primary"
            onPress={() => {
              entry.reset();
              onMode('entry');
            }}
            {...viewOnlyProps(viewOnly)}
          >
            {TARGETS.addEntry}
          </Button>
        ) : null}
      </>
    );
  }

  const title = showing === 'entry' ? TARGETS.entry.title : showing === 'edit' ? TARGETS.form.editTitle : (target?.metricName ?? summary?.metricName ?? TARGETS.details.title);
  return (
    <Drawer
      title={title}
      {...(target && showing === 'entry' ? { description: TARGETS.entry.description(target.metricName, target.periodLabel) } : {})}
      {...(showing === 'edit' ? { description: TARGETS.form.editDescription } : {})}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!busy}
      isKeyboardDismissDisabled={busy}
      footer={footer}
    >
      {body}
    </Drawer>
  );
}

interface DetailsBodyProps {
  /** The loaded target, or null while the drawer's own read is on its way (a row or two of bars in the same boxes). */
  target: WsTarget | null;
  summary: WsTarget | undefined;
  entries: readonly { id: string; entryOn: string; value: number; note: string; enteredBy: { id: string; displayName: string } }[];
  changes: readonly { id: string; summary: string; createdAt: string; actor: { id: string; displayName: string } | null }[];
}

function DetailsBody({ target, summary, entries, changes }: DetailsBodyProps): ReactNode {
  const shown = target ?? summary;
  const bar = (width: `${number}%`): ReactNode => <SkeletonBar width={width} />;
  const columns: DataTableColumn<DetailsBodyProps['entries'][number]>[] = [
    { id: 'date', header: TARGETS.details.entryDate, width: '30%', cell: (row) => formatDate(row.entryOn, { dense: true }) },
    { id: 'value', header: TARGETS.details.entryValue, width: '30%', align: 'end', cell: (row) => (target ? formatValue(target.unit, row.value) : row.value) },
    {
      id: 'note',
      header: TARGETS.details.entryNote,
      cell: (row) => (
        <span className={styles.words}>
          {row.note === '' ? null : <span>{row.note}</span>}
          {target && row.enteredBy.id !== target.subject.id ? <span className={styles.muted}>{TARGETS.details.entryBy(row.enteredBy.displayName)}</span> : null}
        </span>
      ),
    },
  ];
  return (
    <div className={styles.drawer}>
      <div className={styles.block}>
        <div className={styles.status}>
          {shown ? (
            <span className={styles.person}>
              <Avatar name={shown.subject.displayName} size="md" />
              <span className={styles.words}>
                <span className={styles.name}>{shown.subject.displayName}</span>
                <span className={styles.muted}>{shown.subject.designation ?? ''}</span>
              </span>
            </span>
          ) : (
            bar('45%')
          )}
          {target ? <StatusChips target={target} /> : null}
        </div>
        {target ? (
          <Standing target={target} />
        ) : (
          <>
            <div className={styles.figures}>{bar('40%')}</div>
            <div className={styles.bars}>
              <ProgressBar label={TARGETS.card.achievement} value={0} valueText="" />
              <ProgressBar label={TARGETS.card.elapsed} value={0} valueText="" size="sm" tone="neutral" />
            </div>
          </>
        )}
      </div>
      <SummaryList
        items={
          target
            ? [
                { term: TARGETS.details.period, value: `${target.periodLabel} · ${formatDate(target.periodFrom, { dense: true })} to ${formatDate(target.periodTo, { dense: true })}` },
                { term: TARGETS.details.target, value: formatValue(target.unit, target.targetValue) },
                { term: TARGETS.details.direction, value: TARGETS.direction[target.direction] },
                { term: TARGETS.details.aggregation, value: TARGETS.aggregation[target.aggregation] },
                { term: TARGETS.details.cadence, value: TARGETS.cadence[target.cadence] },
                { term: TARGETS.details.setBy, value: target.setBy.displayName },
              ]
            : SUMMARY_ROWS.slice(1).map((term) => ({ term, value: bar('50%') }))
        }
      />
      <div className={styles.block}>
        <h3 className={styles.blockTitle}>{TARGETS.details.entries}</h3>
        <DataTable
          caption={TARGETS.details.entriesCaption}
          columns={columns}
          rows={entries}
          rowKey={(row) => row.id}
          loading={target === null}
          empty={<EmptyState title={TARGETS.details.entriesEmpty.title} headingLevel={4}>{TARGETS.details.entriesEmpty.body}</EmptyState>}
        />
      </div>
      {target ? (
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{TARGETS.details.changes}</h3>
          <Timeline
            label={TARGETS.details.changesLabel}
            entries={changes.map((change) => ({
              id: change.id,
              title: change.summary,
              meta: TARGETS.details.changeMeta(change.actor?.displayName ?? '', formatDateTime(change.createdAt)),
            }))}
            empty={<p className={styles.muted}>{TARGETS.details.changesEmpty}</p>}
          />
        </div>
      ) : null}
    </div>
  );
}
