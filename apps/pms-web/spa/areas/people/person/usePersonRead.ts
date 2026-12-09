import type { WsPeopleAdminRow, WsPeoplePerson } from '@pms/contracts/api';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../../apiClient.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { personAdminQuery, personQuery } from '../queries.ts';

export interface PersonRead {
  /** What everyone may see; undefined until it is read. */
  data: WsPeoplePerson | undefined;
  /** What only an admin sees; undefined until it is read, and always for someone who is not an admin. */
  row: WsPeopleAdminRow | undefined;
  /** The read was refused or the person is not there: "could not be found", not "try again". */
  missing: boolean;
  failed: boolean;
  retry: () => void;
}

/** A person for the drawer over the list: its own read (the page's own page reads in its route's loader), and the admin's beside it. */
export function usePersonRead(id: string | undefined, isAdmin: boolean): PersonRead {
  const { api } = useWorkspace();
  const read = useQuery({ ...personQuery(api, id ?? ''), enabled: id !== undefined });
  const adminRead = useQuery({ ...personAdminQuery(api, id ?? ''), enabled: id !== undefined && isAdmin });
  return {
    data: read.data,
    row: adminRead.data?.person,
    missing: read.error instanceof ApiError && read.error.kind === 'rejected',
    failed: read.isError,
    retry: () => void read.refetch(),
  };
}
