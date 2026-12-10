import type { WsPeopleCard } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { PersonCell } from '../components/PersonCell.tsx';
import { Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';

const words = PEOPLE.directory.columns;

/** The directory's columns: the person leads and carries the row's link; what only fills in is "none yet", never blank. */
export const DIRECTORY_COLUMNS: DataTableColumn<WsPeopleCard>[] = [
  { id: 'person', header: words.person, cell: (p) => <PersonCell name={p.displayName} />, title: (p) => p.displayName, width: '30%' },
  { id: 'designation', header: words.designation, cell: (p) => <Wrap>{p.designation ?? PEOPLE.noDesignation}</Wrap> },
  { id: 'department', header: words.department, cell: (p) => <Wrap>{p.department?.name ?? PEOPLE.noDepartment}</Wrap> },
  { id: 'manager', header: words.manager, cell: (p) => <Wrap>{p.manager?.displayName ?? PEOPLE.noManager}</Wrap> },
];
