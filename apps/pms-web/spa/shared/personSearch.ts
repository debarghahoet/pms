// The people search behind PersonPicker (API-341): the picker draws; this reads.
import { WS_ORG_ENDPOINTS } from '@pms/contracts/api';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../apiClient.ts';

/** API-341 takes at most this much text. */
export const SEARCH_TEXT_MAX = 80;

/** The active people whose name or work address starts with `term` (the first people by name when it is empty). */
export const personSearchQuery = (api: ApiClient, term: string) =>
  queryOptions({
    queryKey: ['org', 'people', term] as const,
    queryFn: async ({ signal }) => (await api.request(WS_ORG_ENDPOINTS['API-341'], { query: term === '' ? {} : { q: term }, signal })).data.items,
    placeholderData: keepPreviousData, // the last list stays while the next is read, so the open list never blinks
    staleTime: 30_000,
  });
