// A write from a workspace page (docs/dev/workspace-ui.md): one POST with a new Idempotency-Key per press, then every
// read the write changed is read again before the button stops being busy, so the page never shows the old data as new.
import { type QueryKey, useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, type ApiClient, newIdempotencyKey } from '../apiClient.ts';
import { PAGE_STATES } from './copy.ts';
import { useWorkspace } from './workspace.ts';

export interface WriteOptions<TData, TVariables> {
  /**
   * Query keys other pages read that this write changed, by prefix: `[['goals'], ['home']]`. The page the person is on
   * needs none: its loaders run again whatever is listed.
   */
  invalidates?: readonly QueryKey[];
  /** After the reads have come back: close the dialog, navigate, announce. */
  onDone?: (data: TData, variables: TVariables) => void | Promise<void>;
}

/**
 * A mutation for one write. `send` calls the API with the key it is given; the result is React Query's, so a button
 * takes `isPending` and a form shows `writeMessage(error)`.
 *
 *   const save = useWrite((api, body: ObjectiveBody, idempotencyKey) =>
 *     api.request(OKR_ENDPOINTS['API-201'], { body, idempotencyKey }).then((answer) => answer.data));
 *   <Button variant="primary" isPending={save.isPending} pendingLabel="Saving…" onPress={() => save.mutate(values)}>
 */
export function useWrite<TVariables = void, TData = unknown>(
  send: (api: ApiClient, variables: TVariables, idempotencyKey: string) => Promise<TData>,
  { invalidates = [], onDone }: WriteOptions<TData, TVariables> = {},
): UseMutationResult<TData, Error, TVariables> {
  const { api, queryClient } = useWorkspace();
  const router = useRouter();
  return useMutation<TData, Error, TVariables>({
    mutationFn: async (variables) => {
      const data = await send(api, variables, newIdempotencyKey());
      await Promise.all(invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      await router.invalidate(); // this page's loaders, which read afresh
      await onDone?.(data, variables);
      return data;
    },
  });
}

/**
 * The sentence a failed write shows beside its form, or null when there is nothing for the form to say: no failure,
 * or one the shell already shows (no answer, a pause, read-only mode, maintenance, a session that ended).
 */
export function writeMessage(error: unknown, fallback: string = PAGE_STATES.notSaved): string | null {
  if (error === null || error === undefined) return null;
  if (!(error instanceof ApiError)) return fallback;
  if (error.kind === 'rejected') return error.apiMessage ?? fallback;
  return error.kind === 'contract' ? fallback : null;
}

const FieldDetails = z.object({ fields: z.union([z.array(z.string()), z.record(z.string(), z.unknown())]) });

/**
 * The fields a refused write names, from the API's `details.fields` (VALIDATION_FAILED): paths into the body, such as
 * `title` or `keyResults.0.target`. Empty when the refusal names none. The form says what is wrong with each in its
 * own words, on the field's `errorMessage`.
 */
export function invalidFields(error: unknown): string[] {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return [];
  const details = FieldDetails.safeParse(error.details);
  if (!details.success) return [];
  return Array.isArray(details.data.fields) ? details.data.fields : Object.keys(details.data.fields);
}
