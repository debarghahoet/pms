import { QueryClient } from '@tanstack/react-query';

/**
 * The one query client (11 §11.19). Data lives in memory only (08 §2.6, AZ-51).
 * - No background refetch: visible content changes only in a route's swap or in answer to the person's action.
 * - No retries: pauses and network errors are shown by UX-33 and 09 §3.10, and a write is sent only when pressed.
 * - `networkMode: 'always'`: the library's default holds a request while the browser reports itself offline and
 *   sends it on reconnect, a write nobody pressed. Here the request is tried and fails, and the API client reports it.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: false,
        networkMode: 'always',
      },
      mutations: {
        retry: false,
        networkMode: 'always',
      },
    },
  });
}
