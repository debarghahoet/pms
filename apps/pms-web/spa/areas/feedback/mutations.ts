// The feedback area's writes, one hook each. A write reads again what it changed (the area's lists, and the home
// page's counts) before its button stops being busy. What happens after it (a toast, closing the overlay, leaving the
// page) is the caller's `onDone`.
import {
  WS_FEEDBACK_ENDPOINTS,
  type WsAnswer,
  type WsFeedbackCreate,
  type WsFeedbackGive,
  type WsFeedbackSettings,
  type WsQuestionSet,
} from '@pms/contracts/api';
import { useWrite } from '../../shared/write.ts';

const INVALIDATES = [['feedback'], ['home']] as const;

/** A new request to some reviewers (API-261). */
export const useCreateRequest = (onDone: (sent: WsFeedbackCreate) => void) =>
  useWrite((api, body: WsFeedbackCreate, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-261'], { body, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: INVALIDATES,
    onDone: (_answer, sent) => onDone(sent),
  });

/** Feedback given without being asked (API-268). */
export const useGiveFeedback = (onDone: () => void) =>
  useWrite((api, body: WsFeedbackGive, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-268'], { body, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: INVALIDATES,
    onDone,
  });

/** A reviewer's answers, first time or changed (API-264). */
export const useSubmitAnswers = (requestId: string, onDone: () => void) =>
  useWrite((api, body: { answers: WsAnswer[] }, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-264'], { params: { id: requestId }, body, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: INVALIDATES,
    onDone,
  });

/** A reviewer's refusal, with a reason (API-265). */
export const useDeclineRequest = (onDone: () => void) =>
  useWrite(
    (api, input: { id: string; reason: string }, key) =>
      api.request(WS_FEEDBACK_ENDPOINTS['API-265'], { params: { id: input.id }, body: { reason: input.reason }, idempotencyKey: key }).then((answer) => answer.data),
    { invalidates: INVALIDATES, onDone },
  );

/** Closes a request to new answers (API-266). */
export const useCloseRequest = (onDone: () => void) =>
  useWrite((api, requestId: string, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-266'], { params: { id: requestId }, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: INVALIDATES,
    onDone,
  });

/** Releases a request's results to the person it is about (API-267). */
export const useReleaseRequest = (onDone: () => void) =>
  useWrite((api, requestId: string, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-267'], { params: { id: requestId }, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: INVALIDATES,
    onDone,
  });

/** The default questions (API-270). Only the area's own reads are read again: nothing else shows them. */
export const useSaveQuestions = (onDone: () => void) =>
  useWrite<WsQuestionSet, WsFeedbackSettings>((api, questions, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-270'], { body: { questions }, idempotencyKey: key }).then((answer) => answer.data), {
    invalidates: [['feedback']],
    onDone,
  });
