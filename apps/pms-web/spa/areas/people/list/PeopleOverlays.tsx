// The overlays over the list: a person's details for everyone, and for an admin the add and edit drawers, the file of
// people and the department dialog. Each is its own chunk, fetched when it is first opened (or after the page, by
// `preloadAdmin`), and mounted once opened.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { OnceOpened } from '../components/OnceOpened.tsx';
import { AddPersonDrawer, BulkDrawer, DepartmentDialog, EditPersonDrawer, PersonDrawer } from '../lazy.ts';
import type { PeopleSearch } from '../model.ts';
import type { PeopleOverlays as Overlays } from './usePeopleOverlays.ts';

export interface PeopleOverlaysProps {
  overlays: Overlays;
  search: PeopleSearch;
  admin: boolean;
  departments: readonly WsPeopleDepartment[];
  actions: PersonActions;
  onEdit: (id: string) => void;
  personHref: (id: string) => string;
}

export function PeopleOverlays({ overlays, search, admin, departments, actions, onEdit, personHref }: PeopleOverlaysProps): ReactNode {
  const { person, edit, add, dept, addOpen, editId, detailsOpen, deptValue } = overlays;
  return (
    <>
      <OnceOpened open={detailsOpen}>
        <PersonDrawer id={detailsOpen ? person.value : undefined} isOpen={detailsOpen} isAdmin={admin} actions={actions} onEdit={onEdit} hrefOf={personHref} onOpenChange={person.onOpenChange} />
      </OnceOpened>
      {admin ? (
        <>
          <OnceOpened open={addOpen && search.add === 'one'}>
            <AddPersonDrawer isOpen={addOpen && search.add === 'one'} departments={departments} onClose={add.close} />
          </OnceOpened>
          <OnceOpened open={addOpen && search.add === 'many'}>
            <BulkDrawer isOpen={addOpen && search.add === 'many'} departments={departments} onClose={add.close} />
          </OnceOpened>
          <OnceOpened open={editId !== undefined}>
            <EditPersonDrawer id={editId} departments={departments} onClose={edit.close} />
          </OnceOpened>
          <OnceOpened open={deptValue !== undefined}>
            <DepartmentDialog value={deptValue} departments={departments} onClose={dept.close} />
          </OnceOpened>
        </>
      ) : null}
    </>
  );
}
