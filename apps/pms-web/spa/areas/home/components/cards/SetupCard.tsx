// "Workspace set-up" (admins): how far the workspace is set up, each count a link to where it is managed. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { formatCount } from '../../../../format.ts';
import { FactLink, SeeAll } from './parts.tsx';

const S = HOME_PAGE.setup;

export function SetupCard({ data: setup }: { data: NonNullable<WsHome['setup']> }): ReactNode {
  const cycle = setup.reviewCycleActive ? S.cycleActive : setup.reviewCycleStarted ? S.cycleStarted : S.cycleNone;
  return (
    <Card as="section" className="motion-rise" heading={S.title} description={S.note} actions={<SeeAll href="/people?view=admin">{S.managePeople}</SeeAll>}>
      <SummaryList
        variant="rows"
        items={[
          { term: S.people, value: <FactLink term={S.people} href="/people?view=admin">{formatCount(setup.people)}</FactLink> },
          { term: S.departments, value: <FactLink term={S.departments} href="/people?view=departments">{formatCount(setup.departments)}</FactLink> },
          { term: S.companyGoals, value: <FactLink term={S.companyGoals} href="/goals?view=company">{formatCount(setup.companyGoals)}</FactLink> },
          { term: S.cycle, value: <FactLink term={S.cycle} href="/reviews?tab=cycles">{cycle}</FactLink> },
          { term: S.invitations, value: setup.canInvite ? S.canInvite : S.cannotInvite },
        ]}
      />
    </Card>
  );
}
