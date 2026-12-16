import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { Button, Link, Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { type PersonActions } from '../actions/usePersonActions.tsx';
import { PEOPLE } from '../copy.ts';

export interface DrawerFooterProps {
  id: string;
  /** The admin's row for this person, once read; the admin's buttons wait for it, in the footer's own place. */
  row: WsPeopleAdminRow | undefined;
  actions: PersonActions;
  onEdit: (id: string) => void;
}

/** The drawer's footer: the link to the person's own page for everyone, and for an admin the person's actions and Edit. */
export function DrawerFooter({ id, row, actions, onEdit }: DrawerFooterProps): ReactNode {
  const viewOnly = useViewOnly();
  return (
    <>
      <Link href={`/people/${id}`} variant="standalone" data-footer-lead>
        {PEOPLE.actions.openPage}
      </Link>
      {row === undefined ? null : (
        <>
          <Menu label={PEOPLE.actions.more} items={actions.moreItems(row)} />
          {row.state === 'deactivated' ? null : (
            <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => onEdit(row.id)}>
              {PEOPLE.actions.edit}
            </Button>
          )}
        </>
      )}
    </>
  );
}
