import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { Button, Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, ViewAsButton, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { PEOPLE } from '../copy.ts';

export interface PageActionsProps {
  row: WsPeopleAdminRow;
  actions: PersonActions;
  onEdit: (id: string) => void;
}

/** An admin's buttons in the person's page header: view as, edit, and the rest in a menu. A deactivated person can only be reactivated. */
export function PageActions({ row, actions, onEdit }: PageActionsProps): ReactNode {
  const viewOnly = useViewOnly();
  const active = row.state !== 'deactivated';
  return (
    <>
      {active ? <ViewAsButton person={{ id: row.id, displayName: row.displayName }} /> : null}
      {active ? (
        <Button {...viewOnlyProps(viewOnly)} onPress={() => onEdit(row.id)}>
          {PEOPLE.actions.edit}
        </Button>
      ) : null}
      <Menu label={PEOPLE.actions.more} items={actions.moreItems(row)} />
    </>
  );
}
