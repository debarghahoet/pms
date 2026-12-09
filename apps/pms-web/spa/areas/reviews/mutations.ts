// The reviews area's writes: every POST a screen makes, with the reads it changes and the toast that says it worked. Kept
// apart from ./queries.ts, which the router loads at once: this file comes with the screens that write. A refusal is the
// caller's to show (`writeMessage`, `invalidFields`); a success is the toast here.
import {
  WS_REVIEWS_ENDPOINTS,
  type WsGrade,
  type WsReviewAcknowledgeBody,
  type WsReviewCalibrateBody,
  type WsReviewCycleBody,
  type WsReviewExtendBody,
  type WsReviewManagerBody,
  type WsReviewSelfBody,
  type WsReviewState,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { newIdempotencyKey } from '../../apiClient.ts';
import { useWrite } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { REVIEWS } from './copy.ts';

const EVERYTHING = [['reviews'], ['home']] as const;

/** Makes a cycle (API-288). */
export function useCreateCycle(onDone: () => void) {
  const N = REVIEWS.cycles.new;
  return useWrite(
    (client, body: WsReviewCycleBody, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-288'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: EVERYTHING,
      onDone: (_data, body) => {
        onDone();
        toast.success(N.created(body.name), { description: N.createdNext });
      },
    },
  );
}

/** Moves a cycle on from the state the admin saw (API-289): starting it, opening a stage, publishing the grades, closing it. */
export function useAdvanceCycle(cycleId: string, onDone: () => void) {
  return useWrite(
    (client, from: WsReviewState, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-289'], { params: { id: cycleId }, body: { from }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: EVERYTHING,
      onDone: (data, from) => {
        onDone();
        const step = REVIEWS.cycles.advance[from];
        toast.success(typeof step.done === 'function' ? step.done(data.published) : step.done);
      },
    },
  );
}

/** Gives chosen people more time for one stage (API-291). */
export function useExtendDue(cycleId: string, onDone: () => void) {
  return useWrite(
    (client, body: WsReviewExtendBody, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-291'], { params: { id: cycleId }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews']],
      onDone: (data) => {
        onDone();
        toast.success(REVIEWS.cycles.extend.done(data.updated));
      },
    },
  );
}

/** Saves the default grade scale (API-293). `onDone` gets the scale as saved. */
export function useSaveGrades(onDone: (saved: readonly WsGrade[]) => void) {
  const G = REVIEWS.grades;
  return useWrite(
    (client, body: { gradeScale: WsGrade[] }, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-293'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews']],
      onDone: (saved) => {
        onDone(saved.gradeScale);
        toast.success(G.saved, { description: G.savedNext });
      },
    },
  );
}

/** Sets one review's final grade and potential (API-285). */
export function useCalibrate(reviewId: string, onDone: () => void) {
  return useWrite(
    (client, body: WsReviewCalibrateBody, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-285'], { params: { id: reviewId }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: EVERYTHING,
      onDone: () => {
        toast.success(REVIEWS.calibration.drawer.saved);
        onDone();
      },
    },
  );
}

/** The person acknowledges their published result (API-286). */
export function useAcknowledge(reviewId: string) {
  const A = REVIEWS.review.result.acknowledge;
  return useWrite(
    (client, body: WsReviewAcknowledgeBody, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-286'], { params: { id: reviewId }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: EVERYTHING,
      onDone: () => {
        toast.success(A.done, { description: A.doneNext });
      },
    },
  );
}

/**
 * The self review's and the assessment's saves (API-283, API-284). A long form saves drafts as it is typed and sends once,
 * through FormShell, which owns the pending and error states; so these are plain calls, not `useWrite`. `refresh` reads the
 * page and every reviews read again after a send.
 */
export function useReviewSaves(reviewId: string) {
  const { api, queryClient } = useWorkspace();
  const router = useRouter();
  return {
    saveSelf: (body: Omit<WsReviewSelfBody, 'submit'>, submit: boolean) =>
      api.request(WS_REVIEWS_ENDPOINTS['API-283'], { params: { id: reviewId }, body: { ...body, submit }, idempotencyKey: newIdempotencyKey() }).then((answer) => answer.data),
    saveManager: (body: Omit<WsReviewManagerBody, 'submit'>, submit: boolean) =>
      api.request(WS_REVIEWS_ENDPOINTS['API-284'], { params: { id: reviewId }, body: { ...body, submit }, idempotencyKey: newIdempotencyKey() }).then((answer) => answer.data),
    refresh: async (): Promise<void> => {
      await queryClient.invalidateQueries({ queryKey: ['reviews'] });
      await router.invalidate();
    },
  };
}
