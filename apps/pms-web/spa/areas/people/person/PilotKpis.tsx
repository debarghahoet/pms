// The pilot's addition to a person's page: their KPIs, a short list linking to the page that holds them in full, for whoever may see
// them (themselves, their managers and an admin). Whoever may not gets nothing and is told nothing: the read answers as for an unknown
// person. The route's loader reads it with the page (people/area.ts), so the section is there from the first frame or not at all, and
// never moves what is below it. The full product has no such section: its read is never made.
import { useQuery } from '@tanstack/react-query';
import { Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { personKpisQuery } from '../../../shared/pilotKpis.ts';
import { Block } from '../components/frames.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

/** How many KPIs the list names before it sends the reader to the page that has them all. */
const LISTED = 5;

/** The KPIs this viewer may see for `personId`, or null when there is nothing to show. Only the pilot reads them. */
export function usePilotKpis(personId: string) {
  const { api } = useWorkspace();
  const read = useQuery({ ...personKpisQuery(api, personId), enabled: PRODUCT === 'pilot', retry: false });
  return read.data ?? null;
}

export interface PilotKpisProps {
  personId: string;
  /** The view of the person's KPIs, read once by the page. */
  view: NonNullable<ReturnType<typeof usePilotKpis>>;
}

/** The section: a heading, the titles of the active KPIs and a link to all of them. */
export function PilotKpis({ personId, view }: PilotKpisProps): ReactNode {
  const active = [...view.assigned, ...view.own].filter((kpi) => kpi.state === 'active');
  const href = view.isSelf ? '/kpis' : `/team/${personId}`;
  return (
    <Block title={PEOPLE.details.kpis.heading} level={2}>
      {active.length === 0 ? (
        <Muted as="p">{PEOPLE.details.kpis.none}</Muted>
      ) : (
        <ul className={styles.people} role="list">
          {active.slice(0, LISTED).map((kpi) => (
            <li key={kpi.id} className={styles.personRow}>
              {kpi.title}
            </li>
          ))}
        </ul>
      )}
      <Link href={href} variant="standalone">
        {PEOPLE.details.kpis.open}
      </Link>
    </Block>
  );
}
