// The one-on-ones area's reads. Every key starts with `one-on-ones`, so a write elsewhere can refresh them by prefix.
import { WS_MEETINGS_ENDPOINTS, WS_ORG_ENDPOINTS, type WsMeetingActions, type WsMeetingList } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { KEPT_FRESH_MS, loadQuery } from '../../shared/load.ts';
import type { ActionOwner, ActionState, OneOnOnesTab } from './model.ts';

type View = 'upcoming' | 'past';
type Scope = 'mine' | 'everyone';

export function listQuery(api: ApiClient, view: View, scope: Scope) {
  return queryOptions({
    queryKey: ['one-on-ones', 'list', scope, view] as const,
    queryFn: async ({ signal }) => (await api.request(WS_MEETINGS_ENDPOINTS['API-240'], { query: { view, scope }, signal })).data,
  });
}

export function actionsQuery(api: ApiClient, owner: ActionOwner, state: ActionState) {
  return queryOptions({
    queryKey: ['one-on-ones', 'actions', owner, state] as const,
    queryFn: async ({ signal }) => (await api.request(WS_MEETINGS_ENDPOINTS['API-241'], { query: { owner, state }, signal })).data,
  });
}

export function meetingQuery(api: ApiClient, id: string) {
  return queryOptions({
    queryKey: ['one-on-ones', 'meeting', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_MEETINGS_ENDPOINTS['API-243'], { params: { id }, signal })).data,
  });
}

/** Who the signed-in person reports to, for the schedule form's first choice. Read when the form opens. */
export function myManagerQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['one-on-ones', 'manager'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_ORG_ENDPOINTS['API-340'], { signal })).data.manager,
    staleTime: KEPT_FRESH_MS,
  });
}

export interface ListData {
  /** The meetings of the tab. */
  readonly list: WsMeetingList;
  /** The action items, on the action items tab only. */
  readonly actions: WsMeetingActions | null;
  /** The figures above the tabs: always the signed-in person's own. */
  readonly figures: WsMeetingList['figures'];
}

export interface ListDeps {
  readonly tab: OneOnOnesTab;
  readonly owner: ActionOwner;
  readonly state: ActionState;
  readonly when: View;
}

/**
 * The list page's read: the tab's own list and the figures above it. A tab that is not a meeting list (the action
 * items) reads the upcoming meetings too, for the figures. Either failing is the page's failure.
 */
export async function loadList(queryClient: QueryClient, api: ApiClient, deps: ListDeps) {
  const meetingsView: View = deps.tab === 'past' ? 'past' : deps.tab === 'everyone' ? deps.when : 'upcoming';
  const scope: Scope = deps.tab === 'everyone' ? 'everyone' : 'mine';
  const [, meetings, figures, actions] = await Promise.all([
    // the schedule form's first choice, kept for a minute: read with the page so the form opens with it, and a failure costs nothing
    queryClient.ensureQueryData(myManagerQuery(api)).then(() => null, () => null),
    loadQuery(queryClient, listQuery(api, meetingsView, scope)),
    // the figures are always the signed-in person's own: the tabs that read someone else's or other views read them again
    scope === 'everyone' || meetingsView === 'past' || deps.tab === 'actions'
      ? loadQuery(queryClient, listQuery(api, 'upcoming', 'mine'))
      : Promise.resolve(null),
    deps.tab === 'actions' ? loadQuery(queryClient, actionsQuery(api, deps.owner, deps.state)) : Promise.resolve(null),
  ]);
  const figuresFrom = figures ?? meetings;
  if (meetings.data === null || figuresFrom.data === null || (actions !== null && actions.data === null)) return { data: null, outOfDate: false } as const;
  const data: ListData = {
    list: meetings.data,
    actions: actions?.data ?? null,
    figures: figuresFrom.data.figures,
  };
  return { data, outOfDate: meetings.outOfDate || figuresFrom.outOfDate || (actions?.outOfDate ?? false) } as const;
}

/** The meeting page's read. A meeting the person has no basis to know is "Page not found". */
export const loadMeeting = (queryClient: QueryClient, api: ApiClient, id: string) =>
  loadQuery(queryClient, meetingQuery(api, id), { missing: 'page' });
