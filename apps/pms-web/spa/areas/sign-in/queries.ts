// What SCR-01 may offer (API-167): whether this deployment serves the provider's sign-in. A deployment still waiting
// for its OAuth client answers `google: false`, and the page says so instead of sending the person to an error page.
// The answer is constant for a deployment, so it is read once, at the first press of a sign-in button: the pages
// themselves load with no call at all, as before. (The sign-in area's other reads, the persona list, are staging's own:
// ./staging/queries.ts.)
import type { Endpoint } from '@pms/contracts/api';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import type { ApiClient } from '../../apiClient.ts';
import type { RouterContext } from '../../routing/shell.tsx';

/** *(proposal: the id, the path and the body)* The Worker's twin is `signInOptionsRoute` (src/routes/google.ts). */
export const SignInOptions = z.strictObject({ google: z.boolean() });
export type SignInOptions = z.infer<typeof SignInOptions>;

export const SIGN_IN_OPTIONS = { id: 'API-167', method: 'GET', path: '/auth/options', response: SignInOptions } as const satisfies Endpoint;

export function signInOptionsQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['sign-in-options'],
    queryFn: async ({ signal }) => (await api.request(SIGN_IN_OPTIONS, { signal })).data,
    staleTime: Infinity,
    retry: false, // no answer is the notice bar's to say; a sign-in doesn't wait on it
  });
}

/**
 * Whether to send the person to the provider. Only the Worker's own "no" holds them back: no answer, or one this
 * build doesn't know, is no reason to stop a sign-in that may well work.
 */
export async function providerOffered({ api, queryClient }: Pick<RouterContext, 'api' | 'queryClient'>): Promise<boolean> {
  try {
    return (await queryClient.fetchQuery(signInOptionsQuery(api))).google;
  } catch {
    return true;
  }
}
