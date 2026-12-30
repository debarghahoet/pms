// A person's own page below its header: a summary row (designation, department, manager, direct reports and, for an admin, state and
// role), then one card with what only an admin sees and the direct reports. The same facts as the drawer's rows, laid out for a page.
import type { WsPeopleAdminRow, WsPeoplePerson } from '@pms/contracts/api';
import { Card, SummaryList, SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';
import { adminItems } from './PersonBody.tsx';
import { PilotKpis, usePilotKpis } from './PilotKpis.tsx';
import { ReportsList } from './ReportsList.tsx';
import { summaryColumns } from './summaryColumns.tsx';
import { useKekaCheck } from './useKekaCheck.ts';
import { useSignInProblems } from './useSignInProblems.ts';

export interface PersonPageBodyProps {
  data: WsPeoplePerson;
  /** The admin's row once read, null while it is read, undefined when the viewer is not an admin. */
  admin: WsPeopleAdminRow | null | undefined;
  hrefOf: (id: string) => string;
}

export function PersonPageBody({ data, admin, hrefOf }: PersonPageBodyProps): ReactNode {
  const kekaCheck = useKekaCheck(data.person.id, admin !== undefined);
  const problems = useSignInProblems(data.person.id, admin !== undefined);
  const items = admin === undefined ? [] : adminItems(admin, 'page', kekaCheck, problems);
  const kpis = usePilotKpis(data.person.id);
  return (
    <>
      <SummaryRow aria-label={PEOPLE.details.summary} columns={summaryColumns(data, admin, hrefOf)} />
      {items.length === 0 && data.reportCount === 0 && kpis === null ? null : (
        <Card>
          <div className={styles.details}>
            {items.length === 0 ? null : <SummaryList items={items} />}
            {/* the page's title is the <h1>, so the headings inside are <h2> */}
            {data.reportCount === 0 ? null : <ReportsList reports={data.directReports} count={data.reportCount} hrefOf={hrefOf} level={2} />}
            {kpis === null ? null : <PilotKpis personId={data.person.id} view={kpis} />}
          </div>
        </Card>
      )}
    </>
  );
}
