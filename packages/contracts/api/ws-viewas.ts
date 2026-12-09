// Admin view-as (API-347, API-348): an admin looks at the app as another person does, read-only, for 30 minutes. It is
// view-only because the product promises employees that private one-on-one notes are theirs alone and that anonymous
// feedback stays anonymous: an admin looking in must not be able to break either promise, or submit anything in
// someone's name. While it is in force the whole app answers as the viewed person and refuses every write.
import { z } from 'zod';
import { Id, Instant } from './http.ts';
import { DisplayName } from './refs.ts';
import type { WsEndpoint } from './ws-org.ts';

/** How long one viewing lasts before the admin is themselves again. */
export const WS_VIEW_AS_MINUTES = 30;
/** The reason is recorded with the viewing: why this person's view is needed. */
export const WS_VIEW_AS_REASON_MIN = 5;
export const WS_VIEW_AS_REASON_MAX = 300;

/** API-347's body: who to view as, and why. */
export const WsViewAsStart = z.strictObject({
  personId: Id,
  reason: z.string().trim().min(WS_VIEW_AS_REASON_MIN).max(WS_VIEW_AS_REASON_MAX),
});
export type WsViewAsStart = z.infer<typeof WsViewAsStart>;

/** API-347's answer: the viewing that began. The browser then reloads, so every screen reads as that person. */
export const WsViewAsStarted = z.strictObject({
  person: z.strictObject({ id: Id, displayName: DisplayName }),
  startedAt: Instant,
  expiresAt: Instant,
});
export type WsViewAsStarted = z.infer<typeof WsViewAsStarted>;

/** API-348's answer: `stopped` is false when there was nothing to stop, so a second press does no harm. */
export const WsViewAsStopped = z.strictObject({ stopped: z.boolean() });
export type WsViewAsStopped = z.infer<typeof WsViewAsStopped>;

export const WS_VIEWAS_ENDPOINTS = {
  'API-347': { id: 'API-347', method: 'POST', path: '/api/v1/org/view-as', body: WsViewAsStart, response: WsViewAsStarted },
  'API-348': { id: 'API-348', method: 'POST', path: '/api/v1/org/view-as/stop', response: WsViewAsStopped },
} as const satisfies Record<string, WsEndpoint>;
