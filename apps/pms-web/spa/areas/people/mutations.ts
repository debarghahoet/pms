// The people area's writes. Every one is a POST through `useWrite`, which sends one request with a new idempotency key,
// reads what it changed again, and then calls `onDone`: what the screen says and closes is the screen's, so it is passed in.
// A write that changes a person invalidates every read of the area (`PEOPLE_READS`).
import {
  PILOT_KEKA_ENDPOINTS,
  PILOT_ORG_ENDPOINTS,
  PILOT_SELF_FEEDBACK_ENDPOINTS,
  type PilotKekaImportResult,
  type PilotKekaScope,
  type PilotKekaScopeBody,
  type PilotSfQuestion,
  type PilotSfQuestionUpdateBody,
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
import { queryOptions, type UseMutationResult } from '@tanstack/react-query';
import { type ApiClient, newIdempotencyKey } from '../../apiClient.ts';
import { PILOT_READS } from '../../shared/pilotKpis.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite } from '../../shared/write.ts';
import { PEOPLE_READS, SF_QUESTIONS_KEY } from './queries.ts';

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

/** Unbinds a person's Google account so their next sign-in binds it again (API-417; the pilot). */
export const useResetSignIn = <P extends Person>(onDone?: Done<{ ok: true }, P>): UseMutationResult<{ ok: true }, Error, P> =>
  useWrite(
    (api, person: P, idempotencyKey) => api.request(PILOT_ORG_ENDPOINTS['API-417'], { params: { personId: person.id }, idempotencyKey }).then((answer) => answer.data),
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
// Pilot org tree: pods, department positions, member overrides, deactivate-and-move-reports

export interface PodCreateVars {
  departmentId: string;
  name: string;
  parentUnitId?: string;
  headPersonId?: string | null;
}

export const useCreatePod = (onDone?: Done<unknown, PodCreateVars>) =>
  useWrite(
    (api, body: PodCreateVars, idempotencyKey) => api.request(PILOT_ORG_ENDPOINTS['API-391'], { body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Only the fields that changed (API-392). */
export interface PodUpdateVars {
  id: string;
  name?: string;
  parentUnitId?: string;
  headPersonId?: string | null;
}

export const useUpdatePod = (onDone?: Done<unknown, PodUpdateVars>) =>
  useWrite(
    (api, { id, ...body }: PodUpdateVars, idempotencyKey) => api.request(PILOT_ORG_ENDPOINTS['API-392'], { params: { id }, body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export const useDeletePod = (onDone?: Done<PilotOrgPodDeleteResult, { id: string }>) =>
  useWrite(
    (api, { id }: { id: string }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-393'], { params: { id }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

export interface PositionCreateVars {
  departmentId: string;
  name: string;
  tier: number;
  description?: string | null;
}

export const useCreatePosition = (onDone?: Done<unknown, PositionCreateVars>) =>
  useWrite(
    (api, body: PositionCreateVars, idempotencyKey) => api.request(PILOT_ORG_ENDPOINTS['API-395'], { body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Only the fields that changed, and the version read (API-396). */
export interface PositionUpdateVars {
  id: string;
  version: number;
  name?: string;
  tier?: number;
  description?: string | null;
  archived?: boolean;
}

export const useUpdatePosition = (onDone?: Done<unknown, PositionUpdateVars>) =>
  useWrite(
    (api, { id, ...body }: PositionUpdateVars, idempotencyKey) => api.request(PILOT_ORG_ENDPOINTS['API-396'], { params: { id }, body, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

/** Only the fields that changed: the server marks each one it receives as set by hand (API-397). */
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

/** Deactivates a person, signs them out and moves their reports (API-399). */
export const useDeactivateAndMove = (onDone?: Done<PilotOrgSlashResult, { personId: string }>) =>
  useWrite(
    (api, { personId }: { personId: string }, idempotencyKey) =>
      api.request(PILOT_ORG_ENDPOINTS['API-399'], { params: { personId }, idempotencyKey }).then((answer) => answer.data),
    options(onDone),
  );

// ---------------------------------------------------------------------------------------------------------------
// The pilot's self feedback questions (decision P10; API-387 to API-389), an admin's writes. A refused one also reads the sets again:
// they may have changed under the drawer.

function useSfWrite<V, D>(send: (api: ApiClient, variables: V, key: string) => Promise<D>, onDone: Done<D, V>) {
  const { queryClient } = useWorkspace();
  return useWrite<V, D>(
    (api, variables, key) =>
      send(api, variables, key).catch(async (error: unknown) => {
        await queryClient.invalidateQueries({ queryKey: SF_QUESTIONS_KEY });
        throw error;
      }),
    { invalidates: PILOT_READS, onDone },
  );
}

/** Adds a question at the end of a set; `departmentId` null is the company's (API-387). */
export const useAddQuestion = (onDone: () => void) =>
  useSfWrite((api, body: { departmentId: string | null; text: string }, key) => api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-387'], { body, idempotencyKey: key }).then((answer) => answer.data), onDone);

/** One change to a question: new text, one place up or down, or delete. */
export type QuestionChange = { question: PilotSfQuestion } & ({ text: string } | { move: 'up' | 'down' } | { archived: true });

/** Edits, moves or deletes one question, with the version it read (API-388). */
export const useChangeQuestion = (onDone: (variables: QuestionChange) => void) =>
  useSfWrite(
    (api, { question, ...change }: QuestionChange, key) => {
      const body: PilotSfQuestionUpdateBody = { version: question.version, ...change };
      return api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-388'], { params: { id: question.id }, body, idempotencyKey: key }).then((answer) => answer.data);
    },
    (_data, variables) => onDone(variables),
  );

/** A department takes a copy of the company's questions as its own, or goes back to the company's (API-389). */
export const useSetMode = (onDone: (variables: { departmentId: string; mode: 'own' | 'company' }) => void) =>
  useSfWrite(
    (api, variables: { departmentId: string; mode: 'own' | 'company' }, key) =>
      api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], { params: { id: variables.departmentId }, body: { mode: variables.mode }, idempotencyKey: key }).then((answer) => answer.data),
    (_data, variables) => onDone(variables),
  );

// ---------------------------------------------------------------------------------------------------------------
// The Keka import (pilot): which Keka departments are in the pilot, what an import would do, and the import.

/**
 * Outside `people` and `org` on purpose, and invalidated by nothing: a check reads Keka some twenty times and Keka allows 50 a minute,
 * so it is read only when the admin presses. A write instead notes that the kept check is out of date.
 */
export const KEKA_PREVIEW_KEY = ['keka-preview'] as const;

/** What was written since a check: kept with the check, so both are still there when the page comes back. */
export interface KekaChange {
  /** The `dataUpdatedAt` of the check it was written over: a later check is a different one. */
  readonly against: number;
  /** The departments saved, when that was the write. */
  readonly scope?: readonly string[];
}

const KEKA_CHANGE_KEY = ['keka-change'] as const;

export const kekaChangeQuery = queryOptions({
  queryKey: KEKA_CHANGE_KEY,
  queryFn: (): Promise<KekaChange | null> => Promise.resolve(null),
  enabled: false,
  gcTime: 30 * 60_000,
});

/** The dry run (API-403). A read, though a POST, so it is here and not in queries.ts; it is asked for by a press and then kept. */
export const kekaPreviewQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: KEKA_PREVIEW_KEY,
    queryFn: async ({ signal }) => (await api.request(PILOT_KEKA_ENDPOINTS['API-403'], { idempotencyKey: newIdempotencyKey(), signal })).data,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60_000,
  });

/** Makes the pilot's departments exactly the ticked ones (API-412). */
export const useSaveKekaDepartments = (onDone?: Done<PilotKekaScope, PilotKekaScopeBody>) => {
  const noteChange = useNoteKekaChange();
  return useWrite(
    (api, body: PilotKekaScopeBody, idempotencyKey) => api.request(PILOT_KEKA_ENDPOINTS['API-412'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: async (data, body) => {
        noteChange({ scope: body.kekaDepartmentIds });
        await onDone?.(data, body);
      },
    },
  );
};

/** Adds and updates the pilot's people from Keka (API-413). No email is sent. */
export const useKekaImport = (): UseMutationResult<PilotKekaImportResult, Error, void> => {
  const noteChange = useNoteKekaChange();
  return useWrite((api, _none: void, idempotencyKey) => api.request(PILOT_KEKA_ENDPOINTS['API-413'], { body: {}, idempotencyKey }).then((answer) => answer.data), {
    invalidates: PEOPLE_READS,
    onDone: () => noteChange({}),
  });
};

function useNoteKekaChange(): (change: Omit<KekaChange, 'against'>) => void {
  const { queryClient } = useWorkspace();
  return (change) => {
    const against = queryClient.getQueryState(KEKA_PREVIEW_KEY)?.dataUpdatedAt ?? 0;
    const note: KekaChange = { ...change, against };
    queryClient.setQueryData(kekaChangeQuery.queryKey, note);
  };
}
