// The admin's email settings (API-409, API-410; P12): builder D writes them. Until then each answers NOT_FOUND `not_built`.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { endpoint, type WsRoute } from '@pms/workspace';

const notBuilt = (): Promise<never> => Promise.reject(new AppError('NOT_FOUND', { reason: 'not_built' }));

export const settingsRoutes: readonly WsRoute[] = [endpoint(PILOT_NOTIFY_ENDPOINTS['API-409'], notBuilt), endpoint(PILOT_NOTIFY_ENDPOINTS['API-410'], notBuilt)];
