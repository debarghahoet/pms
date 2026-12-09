// Edit a person: a drawer over the list with an address (`?edit=<id>`). The person is read first, in their own request;
// Save waits for it, in the same place, so nothing moves when it arrives.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { personAdminQuery } from '../queries.ts';
import { EditPersonForm } from './EditPersonForm.tsx';
import { FormSkeleton } from './FormSkeleton.tsx';
import { FORM_ID } from './fields.tsx';
import { usePendingFlag } from './usePending.ts';

export interface EditPersonDrawerProps {
  /** The person being edited, or undefined while closed. */
  id: string | undefined;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function EditPersonDrawer({ id, departments, onClose }: EditPersonDrawerProps): ReactNode {
  const [pending, report] = usePendingFlag();
  const viewOnly = useViewOnly();
  const { api } = useWorkspace();
  const read = useQuery({ ...personAdminQuery(api, id ?? ''), enabled: id !== undefined });
  const person = read.data?.person ?? null;
  const loading = id !== undefined && person === null && !read.isError;
  return (
    <Drawer
      title={person === null ? PEOPLE.details.title : PEOPLE.form.editTitle(person.displayName)}
      size="lg"
      isOpen={id !== undefined}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          {/* nothing to save until the person is read: the button waits with the form, in the same place */}
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending || loading} pendingLabel={loading ? PEOPLE.form.loading : PEOPLE.form.saving} {...viewOnlyProps(viewOnly)}>
            {PEOPLE.form.save}
          </Button>
        </>
      }
    >
      {id === undefined ? null : read.isError ? (
        <InlineMessage
          variant="error"
          live
          actions={
            <Button size="sm" onPress={() => void read.refetch()}>
              {PEOPLE.tryAgain}
            </Button>
          }
        >
          {PEOPLE.details.failed}
        </InlineMessage>
      ) : person === null ? (
        <FormSkeleton />
      ) : (
        <EditPersonForm key={person.id} person={person} departments={departments} onClose={onClose} onPending={report} />
      )}
    </Drawer>
  );
}
