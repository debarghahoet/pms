// Home while API-340 loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for. The
// header and both sections are the page's own, with their words; only the people are bars (11 §11.6 rules 1 to 4).
import type { ReactNode } from 'react';
import { CardGrid, Page, Section } from '../../shared/layout.tsx';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { PersonCard } from './parts.tsx';

export function HomePending(): ReactNode {
  return (
    <Page title={HOME_PAGE.title} busy>
      <Section title={HOME_PAGE.you.title}>
        <CardGrid columns={3}>
          <PersonCard person={null} relation={HOME_PAGE.you.relation}>
            <div className={styles.chips} />
          </PersonCard>
        </CardGrid>
      </Section>
      <Section title={HOME_PAGE.team.title} note={HOME_PAGE.team.note}>
        <CardGrid columns={3}>
          <PersonCard person={null} relation={HOME_PAGE.team.managerOf} />
          <PersonCard person={null} relation={HOME_PAGE.team.report} />
          <PersonCard person={null} relation={HOME_PAGE.team.report} />
        </CardGrid>
      </Section>
    </Page>
  );
}
