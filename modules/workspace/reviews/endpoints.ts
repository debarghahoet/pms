// The reviews module's endpoints (API-280 to API-295; contract packages/contracts/api/ws-reviews.ts): a person's and a
// manager's reviews, the writes on one review, and what admins do with cycles. See docs/dev/workspace.md.
import type { WsRoute } from '../core/index.ts';
import { adminEndpoints } from './admin.ts';
import { readEndpoints } from './reads.ts';
import { writeEndpoints } from './writes.ts';

export const reviewsEndpoints: readonly WsRoute[] = [...readEndpoints, ...writeEndpoints, ...adminEndpoints];
