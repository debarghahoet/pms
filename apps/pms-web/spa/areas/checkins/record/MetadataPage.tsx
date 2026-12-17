// A record the viewer may know exists but not read (09 SCR-05, LL-28), and an own draft seen while viewing as its
// author: the title, the status and who wrote it, not what it says.
import type { RecordView } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { Page } from '../../../shared/layout.tsx';
import { SubmittedChip } from '../components/SubmittedChip.tsx';
import { CHECKIN, CHECKIN_PURPOSE, RECORD } from '../copy.ts';
import { byLine } from './byLine.ts';

export type MetadataPageProps = { record: Pick<RecordView, 'subject' | 'author' | 'onBehalfOf' | 'recordOn' | 'state'>; me: string };

export function MetadataPage({ record, me }: MetadataPageProps): ReactNode {
  return (
    <Page
      width="measure"
      title={RECORD.titleFor(record.subject.displayName, formatDate(record.recordOn))}
      documentTitle={CHECKIN}
      purpose={CHECKIN_PURPOSE}
      back={RECORD.backOther}
      status={record.state === 'submitted' ? <SubmittedChip /> : null}
      meta={byLine(record.author, record.onBehalfOf, me)}
    >
      <p>{RECORD.metadataOnly}</p>
    </Page>
  );
}
