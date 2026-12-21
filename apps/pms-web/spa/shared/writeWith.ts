// A write that does not read the workspace: the part of the shell that writes (the notifications bell's panel) is imported by the shell, and
// shared/workspace.ts imports the shell, so it may not import `useWrite` (shared/write.ts), which reads the workspace. This is `useWrite`'s body with the
// typed client and the query client given; `useWrite` calls it.
import { type QueryClient, type QueryKey, useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { type ApiClient, newIdempotencyKey } from '../apiClient.ts';

export interface WriteOptions<TData, TVariables> {
  /**
   * Query keys other pages read that this write changed, by prefix: `[['goals'], ['home']]`. The page the person is on
   * needs none: its loaders run again whatever is listed.
   */
  invalidates?: readonly QueryKey[];
  /** After the reads have come back: close the dialog, navigate, announce. */
  onDone?: (data: TData, variables: TVariables) => void | Promise<void>;
}

/** Where a write goes: the typed client and the query client. */
export interface WriteEnv {
  api: ApiClient;
  queryClient: QueryClient;
}

export function useWriteWith<TVariables = void, TData = unknown>(
  { api, queryClient }: WriteEnv,
  send: (api: ApiClient, variables: TVariables, idempotencyKey: string) => Promise<TData>,
  { invalidates = [], onDone }: WriteOptions<TData, TVariables> = {},
): UseMutationResult<TData, Error, TVariables> {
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
