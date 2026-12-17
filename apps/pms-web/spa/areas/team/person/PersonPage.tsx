// One person's page (`/team/<id>`): their performance at the viewer's level. The header names them, with their role, department and how long
// they have been here, and the one action, scheduling a 1:1. Under the quarter picker, rows of equal cards: their goals
// beside their targets, then the four figures, then their 1:1s beside their check-ins, their reviews beside their feedback. It reads API-361 in the route's loader, so the
// page renders once, with its data. Figures, dates and statuses only; what was said is never here.
import { Icon, Toolbar, cx } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../../shared/layout.tsx';
import { periodState } from '../../../shared/period.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { NavButton } from '../components/NavButton.tsx';
import { PeriodControl } from '../components/PeriodControl.tsx';
import styles from '../components/team.module.css';
import { PERSON, TEAM } from '../copy.ts';
import { personMeta } from '../model.ts';
import { personHref } from '../route.ts';
import { CheckinsCard, FeedbackCard, OneOnOnesCard, ReviewsCard } from './FactsCards.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import { PersonKpis } from './PersonKpis.tsx';
import { TargetsCard } from './TargetsCard.tsx';

const personApi = getRouteApi('/signed-in/team/$personId');

export function PersonPage(): ReactNode {
  const { data, outOfDate } = personApi.useLoaderData();
  const { personId } = personApi.useParams();
  const search = personApi.useSearch();
  const navigate = useNavigate();
  const viewOnly = useViewOnly();

  if (data === null) {
    return (
      <Page title={PERSON.title} purpose={PERSON.purpose} back={PERSON.back}>
        <PageError>{PERSON.failed}</PageError>
      </Page>
    );
  }
  const current = data.periods.current;
  const state = periodState(data.period.key, current);
  const quarter = TEAM.period.name(data.period.key);
  return (
    <Page
      title={data.person.displayName}
      purpose={PERSON.purpose}
      back={PERSON.back}
      meta={personMeta(data)}
      actions={
        viewOnly ? null : (
          <NavButton variant="primary" href="/one-on-ones?schedule=new">
            <Icon name="calendar" />
            {PERSON.schedule}
          </NavButton>
        )
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Toolbar
          className={cx(styles.toolbar)}
          aria-label={PERSON.toolbar}
          end={<PeriodControl period={search.period ?? current} periods={data.periods.quarters} current={current} onChange={(period) => void navigate({ href: personHref(personId, period) })} />}
        />
        <DashRow height="panel" columns="1-1">
          <GoalsCard goals={data.goals} empty={PERSON.cards.goals.empty(state, quarter)} caption={PERSON.cards.goals.caption(state, quarter)} />
          <TargetsCard targets={data.targets} empty={PERSON.cards.targets.empty(state, quarter)} caption={PERSON.cards.targets.caption(state, quarter)} />
        </DashRow>
        <PersonKpis data={data} />
        <DashRow height="chart" columns="1-1">
          <OneOnOnesCard data={data} />
          <CheckinsCard data={data} />
        </DashRow>
        <DashRow height="panel" columns="1-1">
          <ReviewsCard data={data} />
          <FeedbackCard data={data} />
        </DashRow>
      </Dash>
    </Page>
  );
}
