// Insights (API-350 to API-359; paths under /api/v1/insights). Its module agent fills this file: zod schemas with the
// `WsInsights` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_INSIGHTS_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
