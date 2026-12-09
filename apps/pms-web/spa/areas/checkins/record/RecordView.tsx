// SCR-05, the shared check-in (09 SCR-05, W-04): the version being read, locked, for everyone the policy shows it to,
// then the acknowledgement and the versions.
import type { RecordFull, RecordVersion } from '@pms/contracts/api';
import { announce } from '@pms/ui';
import { type ReactNode, useEffect } from 'react';
import { formatDate } from '../../../format.ts';
import { NotFoundPage } from '../../../routing/outcomes.tsx';
import { Page } from '../../../shared/layout.tsx';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { SubmittedChip } from '../components/SubmittedChip.tsx';
import { VisibleToLine } from '../components/VisibleToLine.tsx';
import { CHECKIN, RECORD } from '../copy.ts';
import { editorModel, visibleToParts } from '../model.ts';
import { Acknowledgement } from './Acknowledgement.tsx';
import { Answers } from './Answers.tsx';
import { byLine } from './byLine.ts';
import { Notices } from './Notices.tsx';
import { Versions } from './Versions.tsx';

export interface RecordViewProps {
  record: RecordFull;
  /** `?v=`: an earlier version, or null for the current one. */
  version: RecordVersion | null;
  me: string;
  /** The editor's submit became this page in place: focus and the announcement follow it, as on a route change. */
  arrivedBySubmit: boolean;
}

/** After a submit that became this page in place: the new h1 is focused and announced, as on a route change. */
function useArrivalFocus(arrived: boolean): void {
  useEffect(() => {
    if (!arrived) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus();
    announce(heading.textContent ?? '');
  }, [arrived]);
}

export function RecordView({ record, version, me, arrivedBySubmit }: RecordViewProps): ReactNode {
  const viewOnly = useViewOnly();
  useArrivalFocus(arrivedBySubmit);
  const shown = version ?? (record.current ? { ...record.current, recordOn: record.recordOn } : null);
  if (!shown) return <NotFoundPage />; // a draft that isn't the viewer's; the loader has refused it already
  const subjectViewing = record.subject.id === me;
  const date = formatDate(shown.recordOn);
  const amender = record.author.id === me || record.onBehalfOf?.id === me;
  return (
    <Page
      width="measure"
      title={subjectViewing ? RECORD.title(date) : RECORD.titleFor(record.subject.displayName, date)}
      documentTitle={CHECKIN}
      back={subjectViewing ? RECORD.backSubject : RECORD.backOther}
      status={record.state === 'submitted' ? <SubmittedChip /> : null}
      meta={`${byLine(record.author, record.onBehalfOf, me)} · ${RECORD.version(shown.seq)}`}
    >
      <Notices record={record} version={version} canAmend={amender && !viewOnly} />
      <VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />
      <Answers model={editorModel(record.form)} record={record} shown={shown} me={me} />
      {version ? null : <Acknowledgement record={record} me={me} />}
      <Versions record={record} shownSeq={shown.seq} me={me} />
    </Page>
  );
}
