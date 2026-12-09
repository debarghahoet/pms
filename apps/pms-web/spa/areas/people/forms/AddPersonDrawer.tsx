// Add a person: a drawer over the list with an address (`?add=one`). A form of eight fields at most, so a drawer and not
// a page of its own; the footer holds the one primary button, which submits the form by its id.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Drawer } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { AddPersonForm } from './AddPersonForm.tsx';
import { FORM_ID } from './fields.tsx';
import { usePendingFlag } from './usePending.ts';

export interface AddPersonDrawerProps {
  isOpen: boolean;
  departments: readonly WsPeopleDepartment[];
  /** Closes the drawer: the page's address does it (Back, or the same entry without the key). */
  onClose: () => void;
}

export function AddPersonDrawer({ isOpen, departments, onClose }: AddPersonDrawerProps): ReactNode {
  const [pending, report] = usePendingFlag();
  const viewOnly = useViewOnly();
  return (
    <Drawer
      title={PEOPLE.form.addTitle}
      description={PEOPLE.form.addHelp}
      size="lg"
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={PEOPLE.form.adding} {...viewOnlyProps(viewOnly)}>
            {PEOPLE.form.add}
          </Button>
        </>
      }
    >
      {isOpen ? <AddPersonForm departments={departments} onClose={onClose} onPending={report} /> : null}
    </Drawer>
  );
}
