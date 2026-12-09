// The feedback module's endpoints. Its module agent fills this table: one `endpoint(contract, handler)` per entry of its
// contract file (packages/contracts/api/ws-feedback.ts). See docs/dev/workspace.md.
import type { WsRoute } from '../core/index.ts';

export const feedbackEndpoints: readonly WsRoute[] = [];
