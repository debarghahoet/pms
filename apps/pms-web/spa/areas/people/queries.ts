// The people area's reads. Every key starts with `people`, so a write that changes a person invalidates them all at
// once (`invalidates: PEOPLE_READS`). The page's loader reads the departments (every screen needs their names); the
// directory, the admin table and a person are read where they are shown, with the filters in their keys.
import { PILOT_KEKA_ENDPOINTS, PILOT_ORG_ENDPOINTS, PILOT_SELF_FEEDBACK_ENDPOINTS, WS_PEOPLE_ENDPOINTS, type WsPeopleState } from '@pms/contracts/api';
import { keepPreviousData, type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

/** Every read of this area, by prefix, for a write to invalidate. Other areas' pickers list people too. */
export const PEOPLE_READS = [['people'], ['org']] as const;

/** The rows a page of the directory and of the admin table holds. */
export const PAGE_SIZE = 25;

export interface ListFilters {
  /** The search text, trimmed; '' for none. */
  readonly q: string;
  /** A department's id; undefined for all. */
  readonly department: string | undefined;
  /** A state; undefined for all (the admin table only). */
  readonly state: WsPeopleState | undefined;
  /** The page, from 1. */
  readonly page: number;
}

const filterQuery = (filters: ListFilters) => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.department === undefined ? {} : { departmentId: filters.department }),
  limit: String(PAGE_SIZE),
  offset: String((filters.page - 1) * PAGE_SIZE),
});

export const departmentsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['people', 'departments'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_PEOPLE_ENDPOINTS['API-301'], { signal })).data,
  });

export const loadDepartments = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, departmentsQuery(api));

export const directoryQuery = (api: ApiClient, filters: ListFilters) =>
  queryOptions({
    queryKey: ['people', 'directory', filters.q, filters.department ?? '', filters.page] as const,
    queryFn: async ({ signal }) => (await api.request(WS_PEOPLE_ENDPOINTS['API-300'], { query: filterQuery(filters), signal })).data,
  });

export const rosterQuery = (api: ApiClient, filters: ListFilters) =>
  queryOptions({
    queryKey: ['people', 'roster', filters.q, filters.department ?? '', filters.state ?? '', filters.page] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_PEOPLE_ENDPOINTS['API-302'], { query: { ...filterQuery(filters), ...(filters.state === undefined ? {} : { state: filters.state }) }, signal })).data,
  });

export const personQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['people', 'person', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_PEOPLE_ENDPOINTS['API-303'], { params: { id }, signal })).data,
  });

export const personAdminQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['people', 'person', id, 'admin'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_PEOPLE_ENDPOINTS['API-304'], { params: { id }, signal })).data,
  });

/** A person's page: a refusal or an unknown id is "Page not found", never a hint that the person exists. */
export const loadPerson = (queryClient: QueryClient, api: ApiClient, id: string) => loadQuery(queryClient, personQuery(api, id), { missing: 'page' });

/** Pilot org tree for one department (API-390). */
export const pilotOrgTreeQuery = (api: ApiClient, departmentId: string) =>
  queryOptions({
    queryKey: ['people', 'pilot-tree', departmentId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-390'], { query: { departmentId }, signal })).data,
    // a switch of department keeps the last tree on screen until the next arrives, so the page never empties and refills
    placeholderData: keepPreviousData,
  });

/** A department's positions with the archived ones (API-394), so an archived position can be restored. Admin only, like the tree. */
export const pilotPositionsQuery = (api: ApiClient, departmentId: string) =>
  queryOptions({
    queryKey: ['people', 'pilot-positions', departmentId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-394'], { query: { departmentId, includeArchived: 'true' }, signal })).data,
  });

/** Recent Keka webhook ingestion events (API-400). */
export const pilotKekaEventsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['people', 'keka-events'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-400'], { query: { limit: '25' }, signal })).data,
  });

/** The open Keka mismatches (API-415): the pilot's, for HR admins only. The key starts with `people`, so fixing a person reads it again. */
export const pilotKekaMismatchesQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['people', 'keka-mismatches'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KEKA_ENDPOINTS['API-415'], { signal })).data,
  });

/** Who cannot sign in yet, and whose sign-in was refused (API-416): the pilot's, for HR admins only. Read and keyed like the mismatches. */
export const pilotSigninAttentionQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['people', 'signin-attention'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-416'], { signal })).data,
  });

/** What deactivating a person would move, from the server's own plan (API-401): read as the confirmation opens, never kept. */
export const pilotSlashPlanQuery = (api: ApiClient, personId: string) =>
  queryOptions({
    queryKey: ['people', 'pilot-slash-plan', personId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-401'], { params: { personId }, signal })).data,
    gcTime: 0,
  });

/** What removing a pod would move, from the server's own plan (API-402). */
export const pilotPodPlanQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['people', 'pilot-pod-plan', id] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_ORG_ENDPOINTS['API-402'], { params: { id }, signal })).data,
    gcTime: 0,
  });

/** The pilot's self feedback questions (decision P10): the company set and each department's own (API-386). The key starts with 'pilot', so every pilot write reads it again. */
export const SF_QUESTIONS_KEY = ['pilot', 'self-feedback', 'questions'] as const;
export const sfQuestionsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: SF_QUESTIONS_KEY,
    queryFn: async ({ signal }) => (await api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-386'], { signal })).data,
  });
