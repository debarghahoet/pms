// 360 feedback (API-260 to API-279; paths under /api/v1/feedback). Its module agent fills this file: zod schemas with the
// `WsFeedback` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_FEEDBACK_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
