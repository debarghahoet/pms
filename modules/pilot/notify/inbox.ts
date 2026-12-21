// The inbox (API-405 to API-408; P12): builder A writes it. The viewer's own items only; GETs never write (no settling here). Until
// then each answers NOT_FOUND `not_built`.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { endpoint, type WsRoute } from '@pms/workspace';

const notBuilt = (): Promise<never> => Promise.reject(new AppError('NOT_FOUND', { reason: 'not_built' }));

export const inboxRoutes: readonly WsRoute[] = [
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-405'], notBuilt),
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-406'], notBuilt),
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-407'], notBuilt),
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-408'], notBuilt),
];
