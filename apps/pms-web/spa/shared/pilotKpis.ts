// The pilot's KPI reads, in shared/ because the people area's person page and the KPI areas both use them. Every key starts with `pilot`, so a write invalidates them all at once (`invalidates: PILOT_READS`).
import { PILOT_KPI_ENDPOINTS, type PilotCheckin, type PilotPeriod } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../apiClient.ts';
import { loadQuery } from './load.ts';

/** Every read of the pilot, by prefix, for a write to invalidate. */
export const PILOT_READS = [['pilot']] as const;

/** My KPIs (API-370). */
export const myKpisQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'kpis', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-370'], { signal })).data,
  });

/** Someone's KPIs, as the viewer may see them (API-371): a refusal is the same as an unknown person. */
export const personKpisQuery = (api: ApiClient, personId: string) =>
  queryOptions({
    queryKey: ['pilot', 'kpis', 'person', personId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-371'], { params: { personId }, signal })).data,
  });

export const loadMyKpis = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, myKpisQuery(api));

/** The people who report to the viewer, with this month's counts (API-377). */
export const teamQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'team'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-377'], { signal })).data,
  });

export const loadTeam = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, teamQuery(api));

/** The people who report to someone the viewer may see, and whom that person reports to (API-414): a manager above going down the line. */
export const personTeamQuery = (api: ApiClient, personId: string) =>
  queryOptions({
    queryKey: ['pilot', 'team', 'person', personId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-414'], { params: { personId }, signal })).data,
  });

/** A report's page: a refusal or an unknown person is "Page not found", never a hint that the person exists. */
export const loadPersonKpis = (queryClient: QueryClient, api: ApiClient, personId: string) => loadQuery(queryClient, personKpisQuery(api, personId), { missing: 'page' });

/** Every department's default period and check-in cadence (API-378): an admin's read. */
export const departmentPeriodsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'departments', 'periods'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-378'], { signal })).data,
  });

/** Sets a department's default period, its default check-in cadence, or both (API-379): an admin's write. */
export const setDepartmentDefaults = (api: ApiClient, id: string, body: { period?: PilotPeriod; checkin?: PilotCheckin }, idempotencyKey: string) =>
  api.request(PILOT_KPI_ENDPOINTS['API-379'], { params: { id }, body, idempotencyKey }).then((answer) => answer.data);
