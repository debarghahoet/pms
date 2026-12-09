// People admin and invitations (API-300 to API-329; paths under /api/v1/people). Its module agent fills this file: zod schemas with the
// `WsPeople` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_PEOPLE_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
