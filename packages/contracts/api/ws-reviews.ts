// Performance reviews and grades (API-280 to API-299; paths under /api/v1/reviews). Its module agent fills this file: zod schemas with the
// `WsReview` name prefix (the index re-exports every file with `export *`, so a shared name breaks everyone) and one
// entry per endpoint in the table below. See docs/dev/workspace.md.
import type { WsEndpoint } from './ws-org.ts';

export const WS_REVIEWS_ENDPOINTS = {} as const satisfies Record<string, WsEndpoint>;
