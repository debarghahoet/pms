import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, type DataTableColumn, Link } from '@pms/ui';
import { PersonCell } from '../components/PersonCell.tsx';
import { Muted, Name, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';

export interface DepartmentColumnsOptions {
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  onEdit: (id: string) => void;
  /** The edit button's props while viewing as someone: off, with the reason. */
  writeProps: { disabledReasonId?: string };
}

/** The departments table's columns: the name leads, the people are a link to the directory filtered to them, Edit ends the row. */
export function departmentColumns({ peopleHref, onEdit, writeProps }: DepartmentColumnsOptions): DataTableColumn<WsPeopleDepartment>[] {
  const words = PEOPLE.departments;
  return [
    { id: 'name', header: words.columns.name, cell: (d) => <Name>{d.name}</Name>, width: '22%' },
    { id: 'parent', header: words.columns.parent, cell: (d) => <Wrap>{d.parent?.name ?? words.topLevel}</Wrap>, width: '18%' },
    { id: 'head', header: words.columns.head, cell: (d) => (d.head === null ? <Muted>{words.noHead}</Muted> : <PersonCell name={d.head.displayName} />), width: '28%' },
    {
      id: 'people',
      header: words.columns.people,
      align: 'end',
      cell: (d) => (
        <Link href={peopleHref(d.id)} variant="inline">
          {PEOPLE.count(d.peopleCount)}
        </Link>
      ),
    },
    {
      id: 'actions',
      header: words.columns.actions,
      hideHeader: true,
      align: 'end',
      cell: (d) => (
        <Button variant="quiet" size="sm" aria-label={words.editLabel(d.name)} {...writeProps} onPress={() => onEdit(d.id)}>
          {words.editShort}
        </Button>
      ),
    },
  ];
}
