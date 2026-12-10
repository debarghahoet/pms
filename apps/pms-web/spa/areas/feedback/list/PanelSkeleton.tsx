// A tab's panel while the overview loads: its filter row where it has one, and five rows of bars in its columns, so the
// loaded list lands where it stood. In the eager bundle with the frame.
import { SKELETON_ROWS, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import type { FeedbackTab } from '../common/search.ts';
import { FEEDBACK } from '../copy.ts';
import { TableCard } from './TableCard.tsx';

/** The columns each tab's table has, by their headers: the same as the loaded list's, in the same order. */
const HEADERS: Record<FeedbackTab, readonly string[]> = {
  give: [FEEDBACK.table.person, FEEDBACK.table.role, FEEDBACK.table.due, FEEDBACK.table.status, FEEDBACK.table.open],
  about: [FEEDBACK.table.from, FEEDBACK.table.type, FEEDBACK.table.status, FEEDBACK.table.released],
  requested: [FEEDBACK.table.person, FEEDBACK.table.from, FEEDBACK.table.due, FEEDBACK.table.status, FEEDBACK.table.responses],
  given: [FEEDBACK.table.person, FEEDBACK.table.sharing, FEEDBACK.table.when],
};
const CAPTIONS: Record<FeedbackTab, string> = { give: FEEDBACK.table.give, about: FEEDBACK.table.about, requested: FEEDBACK.table.requested, given: FEEDBACK.table.given };
const PLACEHOLDER_ROWS = Array.from({ length: SKELETON_ROWS }, (_, index) => index);
const WIDTHS = ['55%', '40%', '35%', '45%', '30%'] as const;

export function PanelSkeleton({ tab }: { tab: FeedbackTab }): ReactNode {
  return (
    <TableCard
      placeholder
      heading={FEEDBACK.card[tab]}
      info={FEEDBACK.card.info[tab]}
      caption={CAPTIONS[tab]}
      columns={HEADERS[tab].map((header, index) => ({
        id: `c${String(index)}`,
        header,
        cell: (row: number) => <SkeletonBar width={WIDTHS[(row + index) % WIDTHS.length] ?? '40%'} />,
        ...(tab === 'give' && index === 4 ? { hideHeader: true } : {}),
        ...(tab === 'requested' && index === 4 ? { align: 'end' as const } : {}),
      }))}
      rows={PLACEHOLDER_ROWS}
      rowKey={(row) => String(row)}
    />
  );
}
