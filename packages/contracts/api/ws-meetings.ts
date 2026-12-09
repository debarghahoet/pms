// One-on-ones (API-240 to API-259; paths under /api/v1/one-on-ones). Its module agent fills this file: zod schemas with the
// `WsMeeting` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_MEETINGS_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
