// The reviews area's reads: each read's `queryOptions`, the route loaders, and the hooks a drawer reads for itself. Every key
// starts with `reviews`, so a write can refresh them all by prefix. The route's loader reads what its tab needs, and only
// what the person may read: an admin's reads are never asked of anyone else. The writes are in ./mutations.ts.
import {
  WS_REVIEWS_ENDPOINTS,
  type WsReviewCalibration,
  type WsReviewCycles,
  type WsReviewMine,
  type WsReviewSettings,
  type WsReviewTeam,
} from '@pms/contracts/api';
import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import { ApiError, type ApiClient } from '../../apiClient.ts';
import { type Loaded, loadQuery } from '../../shared/load.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { pickCycle, type ReviewsTab } from './model.ts';

export const mineQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['reviews', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-280'], { signal })).data,
  });

export const teamQuery = (api: ApiClient, cycleId: string | undefined) =>
  queryOptions({
    queryKey: ['reviews', 'team', cycleId ?? null] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-281'], { query: cycleId === undefined ? {} : { cycleId }, signal })).data,
  });

export const cyclesQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['reviews', 'cycles'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-287'], { signal })).data,
  });

export const cycleQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['reviews', 'cycle', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-294'], { params: { id }, signal })).data,
  });

export const calibrationQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['reviews', 'calibration', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-290'], { params: { id }, signal })).data,
  });

export const settingsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['reviews', 'settings'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-292'], { signal })).data,
  });

/** What the new-cycle form offers. Read when the drawer opens, not with the page. */
export const optionsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['reviews', 'options'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-295'], { signal })).data,
  });

export const reviewQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['reviews', 'review', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_REVIEWS_ENDPOINTS['API-282'], { params: { id }, signal })).data,
  });

/** What the page shows, by tab. */
export type ReviewsLoad =
  | ({ tab: 'mine'; data: WsReviewMine | null; /** A manager's team, for the figure of assessments left: null when it could not be read, undefined for everyone else. */ team: WsReviewTeam | null | undefined } & Pick<Loaded<unknown>, 'outOfDate'>)
  | ({ tab: 'team'; data: WsReviewTeam | null } & Pick<Loaded<unknown>, 'outOfDate'>)
  | ({ tab: 'cycles'; data: WsReviewCycles | null } & Pick<Loaded<unknown>, 'outOfDate'>)
  | ({ tab: 'calibration'; data: { cycles: WsReviewCycles; calibration: WsReviewCalibration | null } | null } & Pick<Loaded<unknown>, 'outOfDate'>)
  | ({ tab: 'grades'; data: WsReviewSettings | null } & Pick<Loaded<unknown>, 'outOfDate'>);

/** The route's load: the tab's own read for the cycle in the URL. Never throws for an API failure (shared/load.ts). */
export async function loadReviews(queryClient: QueryClient, api: ApiClient, deps: { tab: ReviewsTab; cycle: string | undefined }, manager = false): Promise<ReviewsLoad> {
  switch (deps.tab) {
    case 'team':
      return { tab: 'team', ...(await loadQuery(queryClient, teamQuery(api, deps.cycle))) };
    case 'cycles':
      return { tab: 'cycles', ...(await loadQuery(queryClient, cyclesQuery(api))) };
    case 'grades':
      return { tab: 'grades', ...(await loadQuery(queryClient, settingsQuery(api))) };
    case 'calibration': {
      const cycles = await loadQuery(queryClient, cyclesQuery(api));
      if (cycles.data === null) return { tab: 'calibration', data: null, outOfDate: false };
      const chosen = pickCycle(cycles.data.items, deps.cycle, ['calibration']);
      if (chosen === null || chosen.state === 'draft') return { tab: 'calibration', data: { cycles: cycles.data, calibration: null }, outOfDate: cycles.outOfDate };
      const table = await loadQuery(queryClient, calibrationQuery(api, chosen.id));
      return table.data === null
        ? { tab: 'calibration', data: null, outOfDate: false }
        : { tab: 'calibration', data: { cycles: cycles.data, calibration: table.data }, outOfDate: cycles.outOfDate || table.outOfDate };
    }
    default: {
      // a manager's own page also counts the assessments they still owe, which the team read has
      const [mine, team] = await Promise.all([loadQuery(queryClient, mineQuery(api)), manager ? loadQuery(queryClient, teamQuery(api, undefined)) : Promise.resolve(null)]);
      return { tab: 'mine', ...mine, team: manager ? (team?.data ?? null) : undefined };
    }
  }
}

/** A review's page load: a NOT_FOUND or FORBIDDEN becomes "Page not found". */
export const loadReview = (queryClient: QueryClient, api: ApiClient, id: string) => loadQuery(queryClient, reviewQuery(api, id), { missing: 'page' });

// --- reads a drawer makes for itself --------------------------------------------------------------------------------------

/** True for a read the API refused because the record is not there, or not the person's to see. */
export const isMissingRead = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');

/** One cycle's detail (API-294), read when its drawer opens. */
export function useCycleRead(id: string | undefined) {
  const { api } = useWorkspace();
  return useQuery({ ...cycleQuery(api, id ?? ''), enabled: id !== undefined });
}

/** What the new-cycle form offers (API-295), read when its drawer opens. */
export function useCycleOptions() {
  const { api } = useWorkspace();
  return useQuery(optionsQuery(api));
}

/** One review (API-282) for the calibration drawer; `enabled` is false for a row that is not the drawer's to read. */
export function useReviewRead(id: string | undefined, enabled: boolean) {
  const { api } = useWorkspace();
  return useQuery({ ...reviewQuery(api, id ?? ''), enabled: id !== undefined && enabled });
}
