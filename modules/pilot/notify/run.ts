// "Run reminders now" (API-411; P12): builder C writes it. Admins only, and never in production (404 `not_here`); it settles and makes
// today's reminders and flushes the outbox, as the scheduled run does (locally nothing fires the cron). Until then NOT_FOUND `not_built`.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { endpoint, type WsRoute } from '@pms/workspace';

const notBuilt = (): Promise<never> => Promise.reject(new AppError('NOT_FOUND', { reason: 'not_built' }));

export const runRoutes: readonly WsRoute[] = [endpoint(PILOT_NOTIFY_ENDPOINTS['API-411'], notBuilt)];
