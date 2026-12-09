// Staging's persona list (API-163). Only staging's chunk imports it.
import { PERSONA_ENDPOINTS, type PersonaSignInBody } from '@pms/contracts/api';
import { queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../../apiClient.ts';
import type { RouterContext } from '../../../routing/shell.tsx';

/** API-163, once per page: the list and the provider's state don't change while the page is open. */
export function personaListQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['personas'],
    queryFn: async ({ signal }) => (await api.request(PERSONA_ENDPOINTS['API-163'], { signal })).data,
    staleTime: Infinity,
    retryOnMount: false, // a failure the loader met is said once, not fetched again behind the person's back
  });
}

/** The loader's part (../staging.ts): the list, before the first paint. `prefetchQuery` keeps a failure in the query. */
export function preparePersonas({ api, queryClient }: Pick<RouterContext, 'api' | 'queryClient'>): Promise<void> {
  return queryClient.prefetchQuery(personaListQuery(api));
}

/** The persona sign-in itself, API-164: a 204 on success, which the browser follows by loading afresh. */
export async function signInAsPersona(api: ApiClient, body: PersonaSignInBody, idempotencyKey: string): Promise<void> {
  await api.request(PERSONA_ENDPOINTS['API-164'], { body, idempotencyKey });
}
