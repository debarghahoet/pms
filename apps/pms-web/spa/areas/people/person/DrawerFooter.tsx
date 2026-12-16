import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { Button, Link, Menu } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { type PersonActions } from '../actions/usePersonActions.tsx';
import { PEOPLE } from '../copy.ts';

export interface DrawerFooterProps {
  id: string;
  /** The admin's row for this person (read, or the table's own row for them); undefined for someone who is not an admin, or while none is known. */
  row: WsPeopleAdminRow | undefined;
  /** The signed-in person is an admin: their footer has More and Edit details (Edit but for a deactivated person), drawn held while no row is known. */
  admin: boolean;
  actions: PersonActions;
  onEdit: (id: string) => void;
}

/**
 * The drawer's footer: the link to the person's own page for everyone, and for an admin the person's actions and Edit. An admin's footer is drawn
 * whole from the first frame: from the person's row where one is known, and else with More and Edit details held (disabled, each saying why), so
 * nothing appears or moves when the row arrives.
 */
export function DrawerFooter({ id, row, admin, actions, onEdit }: DrawerFooterProps): ReactNode {
  const viewOnly = useViewOnly();
  const reasonId = useId();
  return (
    <>
      <Link href={`/people/${id}`} variant="standalone" data-footer-lead>
        {PEOPLE.actions.openPage}
      </Link>
      {row === undefined ? (
        admin ? (
          <>
            <VisuallyHidden elementType="span" id={reasonId}>
              {PEOPLE.form.loading}
            </VisuallyHidden>
            <Menu label={PEOPLE.actions.more} items={[]} heldReasonId={reasonId} />
            <Button variant="primary" disabledReasonId={reasonId}>
              {PEOPLE.actions.edit}
            </Button>
          </>
        ) : null
      ) : (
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
