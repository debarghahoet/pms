// The pilot's self feedback questions (decision P10) as the departments view reads and writes them (API-386 to API-389), for an admin.
// The key starts with 'pilot', so every pilot write reads it again. A refused write also reads it again: the set may have changed under the drawer.
import { PILOT_SELF_FEEDBACK_ENDPOINTS, type PilotSfQuestion, type PilotSfQuestionUpdateBody } from '@pms/contracts/api';
import { queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../../apiClient.ts';
import { PILOT_READS } from '../../../shared/pilotKpis.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { useWrite } from '../../../shared/write.ts';

const E = PILOT_SELF_FEEDBACK_ENDPOINTS;
const KEY = ['pilot', 'self-feedback', 'questions'] as const;

/** The company set and each department's own (API-386). */
export const sfQuestionsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: KEY,
    queryFn: async ({ signal }) => (await api.request(E['API-386'], { signal })).data,
  });

function useSfWrite<V, D>(send: (api: ApiClient, variables: V, key: string) => Promise<D>, onDone: (data: D, variables: V) => void) {
  const { queryClient } = useWorkspace();
  return useWrite<V, D>(
    (api, variables, key) =>
      send(api, variables, key).catch(async (error: unknown) => {
        await queryClient.invalidateQueries({ queryKey: KEY });
        throw error;
      }),
    { invalidates: PILOT_READS, onDone },
  );
}

/** Adds a question at the end of a set; `departmentId` null is the company's (API-387). */
export const useAddQuestion = (onDone: () => void) =>
  useSfWrite((api, body: { departmentId: string | null; text: string }, key) => api.request(E['API-387'], { body, idempotencyKey: key }).then((answer) => answer.data), onDone);

export type QuestionChange = { question: PilotSfQuestion } & ({ text: string } | { move: 'up' | 'down' } | { archived: true });

/** Edits, moves or deletes one question, with the version it read (API-388). */
export const useChangeQuestion = (onDone: (variables: QuestionChange) => void) =>
  useSfWrite(
    (api, { question, ...change }: QuestionChange, key) => {
      const body: PilotSfQuestionUpdateBody = { version: question.version, ...change };
      return api.request(E['API-388'], { params: { id: question.id }, body, idempotencyKey: key }).then((answer) => answer.data);
    },
    (_data, variables) => onDone(variables),
  );

/** A department takes a copy of the company's questions as its own, or goes back to the company's (API-389). */
export const useSetMode = (onDone: (variables: { departmentId: string; mode: 'own' | 'company' }) => void) =>
  useSfWrite(
    (api, variables: { departmentId: string; mode: 'own' | 'company' }, key) => api.request(E['API-389'], { params: { id: variables.departmentId }, body: { mode: variables.mode }, idempotencyKey: key }).then((answer) => answer.data),
    (_data, variables) => onDone(variables),
  );
