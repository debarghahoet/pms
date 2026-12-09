// A person's details, as everyone may see them (name, designation, department, manager, direct reports) and, for an
// admin, what only they see (work email, employment type, dates, state and invitation). The same content is the drawer
// over the list (`?person=<id>`) and the body of the person's own page, so the two never disagree.
import type { WsPeopleAdminRow, WsPeoplePerson } from '@pms/contracts/api';
import { Avatar, Button, Drawer, InlineMessage, Link, Menu, SkeletonBar, StatusChip, SummaryList, type SummaryItem } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '../../apiClient.ts';
import { formatDate, istDateOf } from '../../format.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import type { PersonActions } from './actions.tsx';
import { PEOPLE } from './copy.ts';
import { PersonBodySkeleton, PersonCell, StateChip } from './parts.tsx';
import { personAdminQuery, personQuery } from './queries.ts';
import styles from './people.module.css';

/** How an invitation stands, in words: when it was sent, or why it was not. */
export function invitationWords(admin: WsPeopleAdminRow): string {
  const { invitation } = admin;
  if (invitation === null) return PEOPLE.admin.invitationNone;
  if (invitation.sendState === 'sent' && invitation.lastSentAt !== null) return PEOPLE.admin.sentOn(formatDate(istDateOf(invitation.lastSentAt)));
  return PEOPLE.admin.invitation[invitation.sendState];
}

export interface PersonBodyProps {
  data: WsPeoplePerson;
  /** The admin's extra rows: the row once read, null while it is read, undefined when the viewer is not an admin. */
  admin: WsPeopleAdminRow | null | undefined;
  /** The address of a person: the drawer's (`?person=`) or the page's (`/people/<id>`). */
  hrefOf: (id: string) => string;
}

/** The person's rows and their direct reports. The header (their name) is the drawer's title or the page's `<h1>`. */
export function PersonBody({ data, admin, hrefOf }: PersonBodyProps): ReactNode {
  const { person, manager, directReports, reportCount } = data;
  const asked = admin !== undefined;
  const bar = (width: `${number}%`): ReactNode => <SkeletonBar width={width} />;
  const items: SummaryItem[] = [
    { term: PEOPLE.details.department, value: person.department?.name ?? PEOPLE.noDepartment },
    {
      term: PEOPLE.details.manager,
      value: manager === null ? PEOPLE.noManager : <Link href={hrefOf(manager.id)}>{manager.displayName}</Link>,
    },
    { term: PEOPLE.details.reports, value: reportCount === 0 ? PEOPLE.details.reportsNone : PEOPLE.count(reportCount) },
  ];
  if (asked) {
    items.push(
      { term: PEOPLE.details.state, value: admin === null ? bar('30%') : <span className={styles.chips}><StateChip state={admin.state} />{admin.isAdmin ? <StatusChip tone="info">{PEOPLE.admin.adminChip}</StatusChip> : null}</span> },
      { term: PEOPLE.details.email, value: admin === null ? bar('60%') : <span className={styles.text}>{admin.workEmail}</span> },
      { term: PEOPLE.details.employment, value: admin === null ? bar('35%') : PEOPLE.form.types[admin.employmentType] },
      { term: PEOPLE.details.joined, value: admin === null ? bar('40%') : admin.joinedOn === null ? PEOPLE.noValue : formatDate(admin.joinedOn) },
    );
    if (admin !== null && admin.exitedOn !== null) items.push({ term: PEOPLE.details.left, value: formatDate(admin.exitedOn) });
    items.push({ term: PEOPLE.details.invitation, value: admin === null ? bar('50%') : invitationWords(admin) });
  }
  return (
    <div className={styles.details}>
      <div className={styles.head}>
        <Avatar name={person.displayName} size="lg" />
        <span className={styles.name}>{PEOPLE.role(person.designation, person.department?.name ?? null) || PEOPLE.noDesignation}</span>
      </div>
      <SummaryList items={items} />
      {reportCount === 0 ? null : (
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{PEOPLE.details.reportsHeading}</h3>
          <ul className={styles.people} role="list">
            {directReports.map((report) => (
              <li key={report.id} className={styles.personRow}>
                <Link href={hrefOf(report.id)} variant="standalone">
                  <PersonCell name={report.displayName} line={PEOPLE.role(report.designation, report.department?.name ?? null)} />
                </Link>
              </li>
            ))}
          </ul>
          {reportCount > directReports.length ? <p className={styles.muted}>{PEOPLE.details.reportsMore(reportCount - directReports.length)}</p> : null}
        </div>
      )}
    </div>
  );
}

export interface PersonDetailsDrawerProps {
  /** The person in the URL, or undefined while the drawer is closed. */
  id: string | undefined;
  isOpen: boolean;
  isAdmin: boolean;
  actions: PersonActions;
  onEdit: (id: string) => void;
  hrefOf: (id: string) => string;
  onOpenChange: (isOpen: boolean) => void;
}

/** A person over the list: its own read, in the same rows as the loaded view, so nothing moves when it arrives. */
export function PersonDrawer({ id, isOpen, isAdmin, actions, onEdit, hrefOf, onOpenChange }: PersonDetailsDrawerProps): ReactNode {
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const read = useQuery({ ...personQuery(api, id ?? ''), enabled: id !== undefined });
  const adminRead = useQuery({ ...personAdminQuery(api, id ?? ''), enabled: id !== undefined && isAdmin });
  const missing = read.error instanceof ApiError && read.error.kind === 'rejected';
  const data = read.data;
  const row = adminRead.data?.person;

  const footer =
    id === undefined ? undefined : (
      <>
        <Link href={`/people/${id}`} variant="standalone">
          {PEOPLE.actions.openPage}
        </Link>
        {isAdmin && row !== undefined ? (
          <>
            <Menu label={PEOPLE.actions.more} items={actions.items(row).filter((item) => item.id !== 'edit')} />
            {row.state === 'deactivated' ? null : (
              <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => onEdit(row.id)}>
                {PEOPLE.actions.edit}
              </Button>
            )}
          </>
        ) : null}
      </>
    );

  return (
    <Drawer title={data?.person.displayName ?? PEOPLE.details.title} isOpen={isOpen} onOpenChange={onOpenChange} footer={footer}>
      {id === undefined ? null : read.isError ? (
        missing ? (
          <InlineMessage variant="info">{PEOPLE.details.missing}</InlineMessage>
        ) : (
          <InlineMessage
            variant="error"
            actions={
              <Button size="sm" onPress={() => void read.refetch()}>
                {PEOPLE.tryAgain}
              </Button>
            }
          >
            {PEOPLE.details.failed}
          </InlineMessage>
        )
      ) : data === undefined ? (
        <PersonBodySkeleton admin={isAdmin} />
      ) : (
        <PersonBody data={data} admin={isAdmin ? (row ?? null) : undefined} hrefOf={hrefOf} />
      )}
    </Drawer>
  );
}
