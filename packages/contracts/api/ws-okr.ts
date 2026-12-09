// Goals: objectives and key results (API-200 to API-219; paths under /api/v1/goals). Its module agent fills this file: zod schemas with the
// `WsOkr` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_OKR_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
