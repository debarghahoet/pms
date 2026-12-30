// A person's details, as everyone may see them (name, designation, department, manager, direct reports) and, for an
// admin, what only they see (work email, employment type, dates, state and invitation). The same content is the drawer
// over the list (`?person=<id>`) and the body of the person's own page, so the two never disagree.
import type { WsPeopleAdminRow, WsPeoplePerson } from '@pms/contracts/api';
import { Avatar, Link, SkeletonBar, type SummaryItem, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import { Name, Wrap } from '../components/text.tsx';
import { ChipRow } from '../components/frames.tsx';
import { SendChip, StateChip } from '../components/StateChips.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';
import { ReportsList } from './ReportsList.tsx';
import { useKekaCheck } from './useKekaCheck.ts';
import { useSignInProblems } from './useSignInProblems.ts';
import { invitationWords } from './words.ts';

export interface PersonBodyProps {
  data: WsPeoplePerson;
  /** The admin's extra rows: the row once read, null while it is read, undefined when the viewer is not an admin. */
  admin: WsPeopleAdminRow | null | undefined;
  /** The address of a person: the drawer's (`?person=`) or the page's (`/people/<id>`). */
  hrefOf: (id: string) => string;
  /** The level of the headings inside: 2 on the person's page, under its `<h1>`; 3 in the drawer, under its title. */
  headingLevel: 2 | 3;
}

const bar = (width: `${number}%`): ReactNode => <SkeletonBar width={width} />;

/** The invitation: its send state as a chip, and when it went; or that there is none on record. A chip high either way, as its bar is. */
function InvitationValue({ admin }: { admin: WsPeopleAdminRow }): ReactNode {
  if (admin.canSignIn === false && admin.invitation?.sendState !== 'sent') return <ChipRow>{PEOPLE.details.notSentNoAddress}</ChipRow>;
  if (admin.invitation === null) return <ChipRow>{invitationWords(admin)}</ChipRow>;
  return (
    <ChipRow>
      <SendChip state={admin.invitation.sendState} />
      {admin.invitation.sendState === 'sent' && admin.invitation.lastSentAt !== null ? <Muted>{formatDate(istDateOf(admin.invitation.lastSentAt))}</Muted> : null}
    </ChipRow>
  );
}

/** What only an admin sees, as rows (on the person's page, the rows its summary row does not hold): a bar where each value will be while the admin's read is on its way. */
export function adminItems(admin: WsPeopleAdminRow | null, where: 'drawer' | 'page', kekaCheck: readonly string[] = [], problems: readonly string[] = []): SummaryItem[] {
  const words = PEOPLE.details;
  const items: SummaryItem[] = [
    // the person's own page says state and role in its summary row, once
    ...(where === 'page' ? [] : [{ term: words.state, value: admin === null ? <ChipRow>{bar('30%')}</ChipRow> : <StateChip state={admin.state} /> }, { term: words.role, value: admin === null ? bar('25%') : admin.isAdmin ? words.roles.admin : words.roles.member }]),
    { term: words.employeeId, value: admin === null ? bar('30%') : admin.pmsEmployeeId },
    { term: words.companyCode, value: admin === null ? bar('30%') : <Wrap>{admin.companyCode ?? PEOPLE.noValue}</Wrap> },
    { term: words.email, value: admin === null ? bar('60%') : <Wrap>{admin.workEmail}</Wrap> },
    { term: words.employment, value: admin === null ? bar('35%') : PEOPLE.form.types[admin.employmentType] },
    { term: words.joined, value: admin === null ? bar('40%') : admin.joinedOn === null ? PEOPLE.noValue : formatDate(admin.joinedOn) },
  ];
  // the pilot's markers: only a person who cannot sign in, was refused or has an open mismatch has the row
  if (admin !== null && admin.canSignIn === false) items.push({ term: words.signIn, value: <Wrap>{words.cannotSignIn}</Wrap> });
  if (problems.length > 0) items.push({ term: words.signInProblem, value: <Wrap>{problems.join(' ')}</Wrap> });
  if (kekaCheck.length > 0) items.push({ term: words.kekaCheck, value: <Wrap>{kekaCheck.join(' ')}</Wrap> });
  if (admin !== null && admin.exitedOn !== null) items.push({ term: words.left, value: formatDate(admin.exitedOn) });
  items.push({ term: words.invitation, value: admin === null ? <ChipRow>{bar('50%')}</ChipRow> : <InvitationValue admin={admin} /> });
  return items;
}

/** The person's rows and their direct reports. The header (their name) is the drawer's title or the page's `<h1>`. */
export function PersonBody({ data, admin, hrefOf, headingLevel }: PersonBodyProps): ReactNode {
  const { person, manager, directReports, reportCount } = data;
  const kekaCheck = useKekaCheck(person.id, admin !== undefined);
  const problems = useSignInProblems(person.id, admin !== undefined);
  const items: SummaryItem[] = [
    { term: PEOPLE.details.department, value: person.department?.name ?? PEOPLE.noDepartment },
    { term: PEOPLE.details.manager, value: manager === null ? PEOPLE.noManager : <Link href={hrefOf(manager.id)} variant="standalone">{manager.displayName}</Link> },
    { term: PEOPLE.details.reports, value: reportCount === 0 ? PEOPLE.details.reportsNone : PEOPLE.count(reportCount) },
    ...(admin === undefined ? [] : adminItems(admin, 'drawer', kekaCheck, problems)),
  ];
  return (
    <div className={styles.details}>
      <div className={styles.head}>
        <Avatar name={person.displayName} />
        <Name>{PEOPLE.role(person.designation, person.department?.name ?? null) || PEOPLE.noDesignation}</Name>
      </div>
      <SummaryList items={items} />
      {reportCount === 0 ? null : <ReportsList reports={directReports} count={reportCount} hrefOf={hrefOf} level={headingLevel} />}
    </div>
  );
}
