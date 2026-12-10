// A drawer has no route loader, so it makes the arrival the record page's loader makes (../queries.ts `arriveAtRecord`): a draft is read
// fresh each time it opens, so the version it writes against and the text it shows are what the server holds, unless a write has just
// answered with the record (the start's answer, the record's own read before a redirect), which spends no second audited read.
import type { RecordFull } from '@pms/contracts/api';
import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { arriveAtRecord } from '../queries.ts';

/** The record to write in a drawer, read once as the drawer opens (one read for each opening: the id of the opening keys it). */
export function useArrivalRecord(recordId: string, enabled: boolean): UseQueryResult<RecordFull> {
  const { api, queryClient } = useWorkspace();
  const opening = useId();
  return useQuery({
    queryKey: ['checkins', 'opening', recordId, opening],
    queryFn: () => arriveAtRecord(queryClient, api, recordId, 'enter'),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}
