// One served endpoint: its contract entry, its handler, and whether it needs the content keys. A module exports a
// table of these from `<module>/endpoints.ts`; the adapter in apps/pms-web turns each into a route with the usual
// steps (body limit, rate limit, session, CSRF on POST), parses the input with the contract's schemas and answers JSON.
import type { WsEndpoint } from '@pms/contracts/api';
import type { WsContext } from './context.ts';

// zod's own `z.output` and `z.input`, written structurally so this package needs no zod import.
type OutputOf<S> = S extends { _zod: { output: infer O } } ? O : never;

/** The parsed input a handler receives: only what the contract declares; the rest is empty. */
export interface WsInput<E extends WsEndpoint> {
  readonly params: E extends { readonly params: infer P } ? OutputOf<P> : Record<string, never>;
  readonly query: E extends { readonly query: infer Q } ? OutputOf<Q> : Record<string, never>;
  readonly body: E extends { readonly body: infer B } ? OutputOf<B> : undefined;
}

/** What a handler returns: the contract's response, as its schema parses it. */
export type WsOutput<E extends WsEndpoint> = OutputOf<E['response']>;

export type WsHandler<E extends WsEndpoint> = (ctx: WsContext, input: WsInput<E>) => Promise<WsOutput<E>>;

/** An endpoint with its types erased, as the adapter and the tables hold it. */
export interface WsRoute {
  readonly contract: WsEndpoint;
  /** True when the handler seals or opens content: only then does `ctx.keys` exist. */
  readonly content: boolean;
  readonly handle: (ctx: WsContext, input: { readonly params: unknown; readonly query: unknown; readonly body: unknown }) => Promise<unknown>;
}

/**
 * Declares one endpoint: `endpoint(WS_OKR_ENDPOINTS['API-200'], async (ctx, { query }) => …)`. The handler's input
 * and return types come from the contract entry. Pass `{ content: true }` when it calls `seal` or `open`.
 */
export function endpoint<E extends WsEndpoint>(contract: E, handle: WsHandler<E>, options: { readonly content?: boolean } = {}): WsRoute {
  return { contract, content: options.content === true, handle: handle as WsRoute['handle'] };
}
