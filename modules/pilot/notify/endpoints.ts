// The notifications' endpoints (API-405 to API-411; P12), each file's table in turn: the inbox (inbox.ts), the email settings
// (settings.ts) and the run (run.ts). Served only where PRODUCT is "pilot" (modules/pilot/index.ts).
import type { WsRoute } from '@pms/workspace';
import { inboxRoutes } from './inbox.ts';
import { runRoutes } from './run.ts';
import { settingsRoutes } from './settings.ts';

export const notifyEndpoints: readonly WsRoute[] = [...inboxRoutes, ...settingsRoutes, ...runRoutes];
