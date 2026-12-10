// SCR-05, the shared check-in (09 SCR-05, W-04): the version being read, locked, for everyone the policy shows it to,
// then the acknowledgement and the versions.
import type { RecordFull, RecordVersion } from '@pms/contracts/api';
import { announce, SummaryRow } from '@pms/ui';
import { type ReactNode, useEffect } from 'react';
import { formatDate } from '../../../format.ts';
import { NotFoundPage } from '../../../routing/outcomes.tsx';
import { Page } from '../../../shared/layout.tsx';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { SubmittedChip } from '../components/SubmittedChip.tsx';
import { CHECKIN, RECORD, VISIBLE_TO } from '../copy.ts';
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
  const model = editorModel(record.form);
  const concern = model.concern ? shown.answers.find((entry) => entry.questionId === model.concern?.id) : undefined;
  const ackWords = record.ack.state === 'acknowledged' ? RECORD.ackDone : record.ack.state === 'none' ? null : RECORD.ackWaiting;
  return (
    <Page
      width="wide"
      title={subjectViewing ? RECORD.title(date) : RECORD.titleFor(record.subject.displayName, date)}
      documentTitle={CHECKIN}
      back={subjectViewing ? RECORD.backSubject : RECORD.backOther}
      status={record.state === 'submitted' ? <SubmittedChip /> : null}
    >
      <Dash>
        <Notices record={record} version={version} canAmend={amender && !viewOnly} />
        <SummaryRow
          aria-label={RECORD.summary}
          columns={[
            { id: 'held', label: RECORD.held, value: date },
            { id: 'author', label: RECORD.writtenBy, value: byLine(record.author, record.onBehalfOf, me).replace(/^by /, '').replace(/^you/, 'You') },
            { id: 'version', label: RECORD.versionLabel, value: String(shown.seq) },
            ...(concern?.type === 'concern_flag' ? [{ id: 'concern', label: RECORD.concernLabel, value: concern.value ? RECORD.yes : RECORD.no }] : []),
            ...(ackWords === null ? [] : [{ id: 'ack', label: RECORD.ackLabel, value: ackWords }]),
          ]}
        />
        <Answers model={model} record={record} shown={shown} me={me} visibleTo={`${VISIBLE_TO.label} ${visibleToParts(record.visibleTo, me, record.subject).join(' · ')}`} />
        <DashRow height="panel" columns="1-1">
          {version ? null : <Acknowledgement record={record} me={me} />}
          <Versions record={record} shownSeq={shown.seq} me={me} />
        </DashRow>
      </Dash>
    </Page>
  );
}
