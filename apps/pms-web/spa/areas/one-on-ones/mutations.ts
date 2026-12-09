// The one-on-ones area's writes, one hook each. Every write refreshes the home dashboard's reads (its tiles count
// meetings and action items); the page the person is on reads again by itself (shared/write.ts). A component says what
// happens after (a toast, closing its overlay) in `onDone`, and what the person sees of a refusal from the hook's `error`.
// Kept apart from ./queries.ts, which the area's routes import eagerly: nothing here is in the first bundle.
import {
  WS_MEETINGS_ENDPOINTS,
  type WsMeetingCadence,
  type WsMeetingItem,
  type WsMeetingNoteSaved,
  type WsMeetingOutcome,
  type WsMeetingScope,
  type WsMeetingSummary,
} from '@pms/contracts/api';
import type { UseMutationResult } from '@tanstack/react-query';
import { useWrite, type WriteOptions } from '../../shared/write.ts';

const REFRESHES = [['home']] as const;

/** What a caller may add to a write: the step after it has gone through. */
type After<TData, TVariables> = Pick<WriteOptions<TData, TVariables>, 'onDone'>;
type Write<TVariables, TData> = UseMutationResult<TData, Error, TVariables>;

export interface ScheduleBody {
  participantId: string;
  scheduledOn: string;
  startTime: string | null;
  cadence: WsMeetingCadence;
}

export function useScheduleMeeting(after: After<WsMeetingSummary, ScheduleBody>): Write<ScheduleBody, WsMeetingSummary> {
  return useWrite((api, body: ScheduleBody, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-242'], { body, idempotencyKey }).then((answer) => answer.data), {
    invalidates: REFRESHES,
    ...after,
  });
}

export function useCompleteMeeting(meetingId: string, after: After<WsMeetingOutcome, undefined>): Write<undefined, WsMeetingOutcome> {
  return useWrite(
    (api, _: undefined, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-246'], { params: { id: meetingId }, body: {}, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

export interface RescheduleBody {
  scheduledOn: string;
  startTime: string | null;
  scope: WsMeetingScope;
}

export function useRescheduleMeeting(meetingId: string, after: After<WsMeetingOutcome, RescheduleBody>): Write<RescheduleBody, WsMeetingOutcome> {
  return useWrite(
    (api, body: RescheduleBody, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-244'], { params: { id: meetingId }, body, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

export function useCancelMeeting(meetingId: string, after: After<WsMeetingOutcome, WsMeetingScope>): Write<WsMeetingScope, WsMeetingOutcome> {
  return useWrite(
    (api, scope: WsMeetingScope, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-245'], { params: { id: meetingId }, body: { scope }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

/** A tick on an item, from a meeting's page or from the list of action items across meetings. */
export function useToggleItem(): Write<{ meetingId: string; itemId: string; done: boolean }, WsMeetingItem> {
  return useWrite(
    (api, v: { meetingId: string; itemId: string; done: boolean }, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: v.meetingId, itemId: v.itemId }, body: { done: v.done }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES },
  );
}

export function useReorderAgenda(meetingId: string, after: After<unknown, string[]>): Write<string[], unknown> {
  return useWrite(
    (api, itemIds: string[], idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-250'], { params: { id: meetingId }, body: { itemIds }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

export function useAddTalkingPoint(meetingId: string, after: After<WsMeetingItem, string>): Write<string, WsMeetingItem> {
  return useWrite(
    (api, text: string, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-247'], { params: { id: meetingId }, body: { kind: 'talking_point', text }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

export interface SaveItemBody {
  /** The item being edited, or undefined for a new action item. */
  item: WsMeetingItem | undefined;
  /** Whether the signed-in person wrote it: only its author changes its words. */
  mine: boolean;
  text: string;
  owner: string;
  /** `YYYY-MM-DD`, or `''` for none. */
  due: string;
}

/** A new action item, or the changes to one item: its words by their author, its owner and due date by either person. */
export function useSaveItem(meetingId: string, after: After<WsMeetingItem, SaveItemBody>): Write<SaveItemBody, WsMeetingItem> {
  return useWrite(
    (api, { item, mine, text, owner, due }: SaveItemBody, idempotencyKey) => {
      const dueOn = due === '' ? null : due;
      if (item === undefined) {
        return api
          .request(WS_MEETINGS_ENDPOINTS['API-247'], { params: { id: meetingId }, body: { kind: 'action_item', text, ownerId: owner, dueOn }, idempotencyKey })
          .then((answer) => answer.data);
      }
      const isPoint = item.kind === 'talking_point';
      const body: { text?: string; ownerId?: string; dueOn?: string | null } = {};
      if (mine && text !== item.text) body.text = text;
      if (!isPoint && owner !== item.ownerId) body.ownerId = owner;
      if (!isPoint && dueOn !== item.dueOn) body.dueOn = dueOn;
      // nothing changed: nothing to send
      if (Object.keys(body).length === 0) return Promise.resolve(item);
      return api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: meetingId, itemId: item.id }, body, idempotencyKey }).then((answer) => answer.data);
    },
    { invalidates: REFRESHES, ...after },
  );
}

export function useRemoveItem(meetingId: string, after: After<unknown, string>): Write<string, unknown> {
  return useWrite(
    (api, itemId: string, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-249'], { params: { id: meetingId, itemId }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}

export function useSaveNote(meetingId: string, visibility: 'shared' | 'private', after: After<WsMeetingNoteSaved, string>): Write<string, WsMeetingNoteSaved> {
  return useWrite(
    (api, body: string, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-251'], { params: { id: meetingId }, body: { visibility, body }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: REFRESHES, ...after },
  );
}
