// The home dashboard (API-330 to API-339; paths under /api/v1/home). Its module agent fills this file: zod schemas with the
// `WsHome` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_HOME_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
