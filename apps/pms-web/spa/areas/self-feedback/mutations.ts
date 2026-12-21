// Self feedback's writes, one hook each. A write reads again every pilot read before its button stops being busy; what happens after
// (a toast, closing the drawer) is the caller's `onDone`.
import { PILOT_SELF_FEEDBACK_ENDPOINTS, type PilotSelfFeedbackAnswerInput } from '@pms/contracts/api';
import { useRouter } from '@tanstack/react-router';
import { ApiError } from '../../apiClient.ts';
import { PILOT_READS } from '../../shared/pilotKpis.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';

const E = PILOT_SELF_FEEDBACK_ENDPOINTS;

/** Answers an open request (`requestId`) or gives self feedback unasked (API-381). */
export function useSubmit(onDone: () => void) {
  const { queryClient } = useWorkspace();
  const router = useRouter();
  return useWrite(
    (api, body: { requestId?: string; answers: PilotSelfFeedbackAnswerInput[] }, key) =>
      api
        .request(E['API-381'], { body, idempotencyKey: key })
        .then((answer) => answer.data)
        .catch(async (error: unknown) => {
          // the questions changed under the form: read them again, so the form shows the new ones (the form moves what was typed to the questions that read the same)
          if (refusalReason(error) === 'questions_changed') {
            await queryClient.invalidateQueries({ queryKey: ['pilot', 'self-feedback', 'mine'] });
            await router.invalidate();
          }
          throw error;
        }),
    { invalidates: PILOT_READS, onDone },
  );
}

/** The direct manager asks (API-383). */
export const useAsk = (onDone: () => void) =>
  useWrite((api, body: { personId: string; note?: string }, key) => api.request(E['API-383'], { body, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

/** The asker withdraws an open request (API-384). */
export const useWithdraw = (onDone: () => void) =>
  useWrite((api, id: string, key) => api.request(E['API-384'], { params: { id }, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

/** The direct manager's reply, first or edited (API-385). */
export const useReply = (onDone: () => void) =>
  useWrite((api, input: { id: string; comment: string }, key) => api.request(E['API-385'], { params: { id: input.id }, body: { comment: input.comment }, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: PILOT_READS,
    onDone,
  });

/** The `reason` a refused write names in its details (the pilot's 409s: `request_open`, `request_closed`), or null. */
export function refusalReason(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return null;
  const details = error.details;
  if (typeof details === 'object' && details !== null && 'reason' in details && typeof details.reason === 'string') return details.reason;
  return null;
}

/** The sentence for a refused write: the screen's own for a reason it knows, else the API's. */
export function refusedWith(error: unknown, known: Readonly<Record<string, string>>): string | null {
  const reason = refusalReason(error);
  const own = reason === null ? undefined : known[reason];
  return own ?? writeMessage(error);
}
