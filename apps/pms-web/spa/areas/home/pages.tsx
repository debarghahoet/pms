// Home's chunk: the exemplar page (docs/dev/workspace-ui.md). It reads API-340 in its route's loader and shows every
// state a workspace page has: its skeleton (./skeleton.tsx), the data, an empty state with one action, and a failed
// read with a button that reads again. The home module replaces it with the dashboard (API-330 onwards).
import { Button, StatusChip } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid, Page, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { PersonCard } from './parts.tsx';

const homeApi = getRouteApi('/signed-in/home');

/**
 * The data comes with the route (its loader), so the page renders once, with it. A read that failed leaves the last
 * one this visit read, marked as possibly out of date; with none, the page says so, and its button reads again.
 */
export function HomePage(): ReactNode {
  const { data, outOfDate } = homeApi.useLoaderData();
  const navigate = useNavigate();

  if (data === null) {
    return (
      <Page title={HOME_PAGE.title}>
        <PageError>{HOME_PAGE.failed}</PageError>
      </Page>
    );
  }

  const { me, manager, directReports, isAdmin, isManager } = data;
  const toPeople = () => void navigate({ to: '/people' });
  const alone = manager === null && directReports.length === 0;

  return (
    <Page title={HOME_PAGE.title}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <Section title={HOME_PAGE.you.title}>
        <CardGrid columns={3}>
          <PersonCard person={me} relation={HOME_PAGE.you.relation}>
            <div className={styles.chips}>
              {isAdmin ? <StatusChip tone="info">{HOME_PAGE.you.admin}</StatusChip> : null}
              {isManager ? <StatusChip>{HOME_PAGE.you.manager}</StatusChip> : null}
            </div>
          </PersonCard>
        </CardGrid>
      </Section>
      {/* the tours' landmarks (docs/dev/workspace-ui.md, "Tour landmarks"): the main list here, the primary action below */}
      <Section
        tour="home.list"
        title={HOME_PAGE.team.title}
        note={HOME_PAGE.team.note}
        action={isAdmin && !alone ? <Button onPress={toPeople}>{HOME_PAGE.team.manage}</Button> : null}
      >
        {alone ? (
          <PageEmpty
            title={HOME_PAGE.empty.title}
            level={3}
            action={
              isAdmin ? (
                <Button variant="primary" onPress={toPeople} data-tour="home.primary">
                  {HOME_PAGE.empty.action}
                </Button>
              ) : null
            }
          >
            {isAdmin ? HOME_PAGE.empty.admin : HOME_PAGE.empty.other}
          </PageEmpty>
        ) : (
          <CardGrid columns={3} as="list">
            {manager ? <PersonCard as="li" person={manager} relation={HOME_PAGE.team.managerOf} /> : null}
            {directReports.map((person) => (
              <PersonCard key={person.id} as="li" person={person} relation={HOME_PAGE.team.report} />
            ))}
          </CardGrid>
        )}
      </Section>
    </Page>
  );
}
