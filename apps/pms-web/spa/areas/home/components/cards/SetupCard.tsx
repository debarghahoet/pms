// "Workspace set-up" (admins): how far the workspace is set up, each count a link to where it is managed, as the kit's summary row
// (label over value, five columns). A phone wraps it to more lines. One topic.
import type { WsHome } from '@pms/contracts/api';
import { SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatCount } from '../../../../format.ts';
import { HOME_PAGE } from '../../copy.ts';
import { FactLink } from './parts.tsx';

const S = HOME_PAGE.setup;

/** `period`: the quarter in Home's address (none for the running one), so the company goals the figure counts are the ones its link lists. */
export function SetupCard({ data: setup, period }: { data: NonNullable<WsHome['setup']>; period?: string | undefined }): ReactNode {
  const cycle = setup.reviewCycleActive ? S.cycleActive : setup.reviewCycleStarted ? S.cycleStarted : S.cycleNone;
  const link = (term: string, href: string, value: string): ReactNode => <FactLink term={term} href={href}>{value}</FactLink>;
  return (
    <SummaryRow
      fixed
      aria-label={S.title}
      columns={[
        { id: 'people', label: S.people, info: S.peopleInfo, value: link(S.people, '/people?view=admin', formatCount(setup.people)) },
        { id: 'departments', label: S.departments, value: link(S.departments, '/people?view=departments', formatCount(setup.departments)) },
        { id: 'goals', label: S.companyGoals, value: link(S.companyGoals, `/goals?view=company${period === undefined ? '' : `&period=${period}`}`, formatCount(setup.companyGoals)) },
        { id: 'cycle', label: S.cycle, value: link(S.cycle, '/reviews?tab=cycles', cycle) },
        { id: 'invitations', label: S.invitations, value: setup.canInvite ? S.canInvite : S.cannotInvite },
      ]}
    />
  );
}
