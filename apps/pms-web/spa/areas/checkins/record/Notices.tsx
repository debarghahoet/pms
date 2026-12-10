// What the record says about itself above its answers: that it is locked, and that an earlier version is being read.
import type { RecordFull, RecordVersion } from '@pms/contracts/api';
import { InlineMessage, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { RECORD } from '../copy.ts';

export interface NoticesProps {
  record: RecordFull;
  /** `?v=`: an earlier version, or null for the current one. */
  version: RecordVersion | null;
  /** The author, or the manager a delegate wrote for: they can amend, unless the session is view only. */
  canAmend: boolean;
}

/** The amend drawer's address: the record's own, with the version being read kept, so the page behind the drawer does not change. */
const amendHref = (recordId: string, version: RecordVersion | null): string => `/check-ins/${recordId}?${version ? `v=${version.seq}&` : ''}amend=${recordId}`;

export function Notices({ record, version, canAmend }: NoticesProps): ReactNode {
  return (
    <>
      {record.state === 'submitted' && record.firstSubmittedAt ? (
        <InlineMessage
          variant="locked"
          {...(canAmend
            ? {
                actions: (
                  <Link variant="standalone" href={amendHref(record.id, version)}>
                    {RECORD.amend}
                  </Link>
                ),
              }
            : {})}
        >
          {RECORD.locked(formatDateTime(record.firstSubmittedAt))}
          {canAmend ? ` ${RECORD.lockedAmend}` : null}
        </InlineMessage>
      ) : null}
      {version ? (
        <InlineMessage
          variant="info"
          actions={
            <Link variant="standalone" href={`/check-ins/${record.id}`}>
              {RECORD.readCurrent}
            </Link>
          }
        >
          {RECORD.earlier(version.seq, record.currentSeq)}
        </InlineMessage>
      ) : null}
    </>
  );
}
