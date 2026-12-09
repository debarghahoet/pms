import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { subjectsQuery } from '../queries.ts';
import { PeopleField } from './PeopleField.tsx';

/** The people to set a target for: read when the form opens, not with the page, and filtered by what is typed. */
export function PeopleChooser({ value, onChange, errorMessage }: { value: readonly string[]; onChange: (ids: string[]) => void; errorMessage: string | undefined }): ReactNode {
  const { api } = useWorkspace();
  const people = useQuery(subjectsQuery(api));
  const [search, setSearch] = useState('');
  return (
    <PeopleField
      people={people.data?.items}
      status={people.isError ? 'error' : people.isPending ? 'pending' : 'ready'}
      onRetry={() => void people.refetch()}
      search={search}
      onSearch={setSearch}
      value={value}
      onChange={onChange}
      errorMessage={errorMessage}
    />
  );
}
