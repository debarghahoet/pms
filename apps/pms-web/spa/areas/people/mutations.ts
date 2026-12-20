// The people area's writes. Every one is a POST through `useWrite`, which sends one request with a new idempotency key,
// reads what it changed again, and then calls `onDone`: what the screen says and closes is the screen's, so it is passed in.
// A write that changes a person invalidates every read of the area (`PEOPLE_READS`).
import {
  PILOT_ORG_ENDPOINTS,
  type PilotOrgPodDeleteResult,
  type PilotOrgSlashResult,
  type PilotOverrideField,
  WS_PEOPLE_ENDPOINTS,
  type WsPeopleAdd,
  type WsPeopleAdded,
  type WsPeopleDepartmentAdd,
  type WsPeopleInvited,
  type WsPeopleLookedUp,
  type WsPeopleTestEmail,
  type WsPeopleUpdate,
  type WsPeopleWritten,
} from '@pms/contracts/api';
import type { UseMutationResult } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { useWrite } from '../../shared/write.ts';
import { PEOPLE_READS } from './queries.ts';

type Done<TData, TVariables> = (data: TData, variables: TVariables) => void | Promise<void>;
type Person = { readonly id: string };

const options = <TData, TVariables>(onDone: Done<TData, TVariables> | undefined) => ({ invalidates: PEOPLE_READS, ...(onDone === undefined ? {} : { onDone }) });

// ---------------------------------------------------------------------------------------------------------------
// Requests with the key chosen by the caller, for a run that sends the same request again (the file of people)

/** Adds a person (API-305). */
export const addPersonRequest = (api: ApiClient, body: WsPeopleAdd, idempotencyKey: string): Promise<WsPeopleAdded> =>
  api.request(WS_PEOPLE_ENDPOINTS['API-305'], { body, idempotencyKey }).then((answer) => answer.data);

/** Changes a person (API-306). */
export const updatePersonRequest = (api: ApiClient, id: string, body: WsPeopleUpdate, idempotencyKey: string): Promise<WsPeopleWritten> =>
  api.request(WS_PEOPLE_ENDPOINTS['API-306'], { params: { id }, body, idempotencyKey }).then((answer) => answer.data);

/** Which of these work addresses belong to people who can be a manager (API-314): one request for a whole file. */
export const lookUpPeopleRequest = (api: ApiClient, emails: readonly string[], idempotencyKey: string): Promise<WsPeopleLookedUp> =>
  api.request(WS_PEOPLE_ENDPOINTS['API-314'], { body: { emails: [...emails] }, idempotencyKey }).then((answer) => answer.data);

// ---------------------------------------------------------------------------------------------------------------
// A person

export const useAddPerson = (onDone?: Done<WsPeopleAdded, WsPeopleAdd>): UseMutationResult<WsPeopleAdded, Error, WsPeopleAdd> =>
  useWrite((api, body: WsPeopleAdd, idempotencyKey) => addPersonRequest(api, body, idempotencyKey), options(onDone));

export const useUpdatePerson = (id: string, onDone?: Done<WsPeopleWritten, WsPeopleUpdate>): UseMutationResult<WsPeopleWritten, Error, WsPeopleUpdate> =>
  useWrite((api, body: WsPeopleUpdate, idempotencyKey) => updatePersonRequest(api, id, body, idempotencyKey), options(onDone));

/** Sends the invitation again (API-310). */
export const useResendInvitation = <P extends Person>(onDone?: Done<WsPeopleInvited, P>): UseMutationResult<WsPeopleInvited, Error, P> =>
  useWrite(
    (api, person: P, idempotencyKey) => api.request(WS_PEOPLE_ENDPOINTS['API-310'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Makes a person an admin, or removes the role (API-307). */
export const useSetAdmin = <P extends Person>(onDone?: Done<WsPeopleWritten, { person: P; admin: boolean }>): UseMutationResult<WsPeopleWritten, Error, { person: P; admin: boolean }> =>
  useWrite(
    (api, { person, admin }: { person: P; admin: boolean }, idempotencyKey) =>
      api.request(WS_PEOPLE_ENDPOINTS['API-307'], { params: { id: person.id }, body: { admin }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Deactivates a person (API-308). */
export const useDeactivate = <P extends Person>(onDone?: Done<WsPeopleWritten, P>): UseMutationResult<WsPeopleWritten, Error, P> =>
  useWrite(
    (api, person: P, idempotencyKey) => api.request(WS_PEOPLE_ENDPOINTS['API-308'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Reactivates a person (API-309). */
export const useReactivate = <P extends Person>(onDone?: Done<WsPeopleWritten, P>): UseMutationResult<WsPeopleWritten, Error, P> =>
  useWrite(
    (api, person: P, idempotencyKey) => api.request(WS_PEOPLE_ENDPOINTS['API-309'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Sends the invitation to the admin's own address as a test (API-313). It changes nothing a screen reads. */
export const useSendTestEmail = (onDone?: Done<WsPeopleTestEmail, void>): UseMutationResult<WsPeopleTestEmail, Error, void> =>
  useWrite((api, _none: void, idempotencyKey) => api.request(WS_PEOPLE_ENDPOINTS['API-313'], { idempotencyKey }).then((answer) => answer.data), onDone === undefined ? {} : { onDone });

// ---------------------------------------------------------------------------------------------------------------
// A department

/** Adds a department (API-311), or changes the one named by `id` (API-312). */
export const useSaveDepartment = (id: string | null, onDone?: Done<unknown, WsPeopleDepartmentAdd>): UseMutationResult<unknown, Error, WsPeopleDepartmentAdd> =>
  useWrite(
    (api, body: WsPeopleDepartmentAdd, idempotencyKey): Promise<unknown> =>
      (id === null
        ? api.request(WS_PEOPLE_ENDPOINTS['API-311'], { body, idempotencyKey })
        : api.request(WS_PEOPLE_ENDPOINTS['API-312'], { params: { id }, body, idempotencyKey })
      ).then((answer) => answer.data),
    options(onDone),
  );

// ---------------------------------------------------------------------------------------------------------------
// Pilot org tree: pods, department positions, member overrides, slash-and-reparent

export const useCreatePod = (onDone?: Done<unknown, { departmentId: string; name: string; headPersonId?: string | null }>) =>
  useWrite(
    (api, body: { departmentId: string; name: string; headPersonId?: string | null }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-391'], { body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export const useDeletePod = (onDone?: Done<PilotOrgPodDeleteResult, { id: string }>) =>
  useWrite(
    (api, { id }: { id: string }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-393'], { params: { id }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export const useCreatePosition = (onDone?: Done<unknown, { departmentId: string; name: string; tier: number; description?: string | null }>) =>
  useWrite(
    (api, body: { departmentId: string; name: string; tier: number; description?: string | null }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-395'], { body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export interface AssignOrgMemberVars {
  personId: string;
  podId?: string | null;
  managerId?: string | null;
  positionId?: string | null;
  designation?: string | null;
  overrideReason?: string;
}

export const useAssignOrgMember = (onDone?: Done<unknown, AssignOrgMemberVars>) =>
  useWrite(
    (api, { personId, ...body }: AssignOrgMemberVars, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-397'], { params: { personId }, body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export const useResetOrgOverride = (onDone?: Done<{ ok: true; appliedKeka: boolean }, { personId: string; field: PilotOverrideField; applyKeka?: boolean }>) =>
  useWrite(
    (api, { personId, field, applyKeka }: { personId: string; field: PilotOverrideField; applyKeka?: boolean }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-398'], { params: { personId }, body: { field, applyKeka }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export const useSlashOrgMember = (onDone?: Done<PilotOrgSlashResult, { personId: string }>) =>
  useWrite(
    (api, { personId }: { personId: string }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-399'], { params: { personId }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );
