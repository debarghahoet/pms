import { Drawer } from '@pms/ui';
import type { ReactNode } from 'react';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { PEOPLE } from '../copy.ts';
import { DrawerBody } from './DrawerBody.tsx';
import { DrawerFooter } from './DrawerFooter.tsx';
import { usePersonRead } from './usePersonRead.ts';

export interface PersonDrawerProps {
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
export function PersonDrawer({ id, isOpen, isAdmin, actions, onEdit, hrefOf, onOpenChange }: PersonDrawerProps): ReactNode {
  const read = usePersonRead(id, isAdmin);
  return (
    <Drawer
      title={read.data?.person.displayName ?? PEOPLE.details.title}
      tallOnPhone
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      footer={id === undefined ? undefined : <DrawerFooter id={id} row={isAdmin ? read.row : undefined} admin={isAdmin} actions={actions} onEdit={onEdit} />}
    >
      {id === undefined ? null : <DrawerBody id={id} read={read} isAdmin={isAdmin} hrefOf={hrefOf} />}
    </Drawer>
  );
}
