// The KPI writes: each a POST (the registry serves GET and POST only) with a new idempotency key per press, and every read of the pilot
// read again before the button stops being busy (shared/write.ts).
import {
  PILOT_KPI_ENDPOINTS,
  type PilotDeleted,
  type PilotKpiCreateBody,
  type PilotKpiNoteBody,
  type PilotKpiRatingBody,
  type PilotKpiUpdateBody,
  type PilotWritten,
} from '@pms/contracts/api';
import { useWrite } from '../../shared/write.ts';
import { PILOT_READS } from '../../shared/pilotKpis.ts';

type Done<T, V> = (data: T, variables: V) => void | Promise<void>;

export const useCreateKpi = (onDone: Done<PilotWritten, PilotKpiCreateBody>) =>
  useWrite((api, body: PilotKpiCreateBody, idempotencyKey) => api.request(PILOT_KPI_ENDPOINTS['API-372'], { body, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

export interface UpdateVariables {
  id: string;
  body: PilotKpiUpdateBody;
}
export const useUpdateKpi = (onDone: Done<PilotWritten, UpdateVariables>) =>
  useWrite((api, { id, body }: UpdateVariables, idempotencyKey) => api.request(PILOT_KPI_ENDPOINTS['API-373'], { params: { id }, body, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

export const useDeleteKpi = (onDone: Done<PilotDeleted, string>) =>
  useWrite((api, id: string, idempotencyKey) => api.request(PILOT_KPI_ENDPOINTS['API-374'], { params: { id }, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

export interface NoteVariables {
  id: string;
  month: string;
  body: PilotKpiNoteBody;
}
export const useSaveNote = (onDone: Done<PilotWritten, NoteVariables>) =>
  useWrite((api, { id, month, body }: NoteVariables, idempotencyKey) => api.request(PILOT_KPI_ENDPOINTS['API-375'], { params: { id, month }, body, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

export interface RatingVariables {
  id: string;
  periodId: string;
  body: PilotKpiRatingBody;
}
export const useSaveRating = (onDone: Done<PilotWritten, RatingVariables>) =>
  useWrite((api, { id, periodId, body }: RatingVariables, idempotencyKey) => api.request(PILOT_KPI_ENDPOINTS['API-376'], { params: { id, periodId }, body, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });
