// The check-in screens while their record loads: the routes' `pendingComponent`, which the router shows once the load has
// taken 300 ms (11 §11.4 rule 4). Imported by ./area.ts, so in the eager bundle: it stays small. The header is the
// page's own; the body has the record's boxes, a "Visible to" line then sections of a heading and two lines, and is busy.
import type { ReactNode } from 'react';
import { Page, SkeletonRows } from '../../shared/layout.tsx';
import { CHECKIN, CHECKIN_PURPOSE } from './copy.ts';

/** SKELETON of the record, the draft and the amend alike: all three are one reading column. */
export function CheckinPending(): ReactNode {
  return (
    <Page title={CHECKIN} purpose={CHECKIN_PURPOSE} width="measure" busy>
      <SkeletonRows count={4} />
    </Page>
  );
}
