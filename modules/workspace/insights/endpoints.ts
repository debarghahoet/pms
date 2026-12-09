// Insights (API-350): the figures for the people a manager leads, or for everyone when an admin asks. Read-only, and
// open to managers and admins only: anyone else has no basis to know the page exists and gets NOT_FOUND, as for a page
// that is not there. Counts, dates and statuses only, so nothing here opens sealed content: there is no private note and
// no 360 answer in an answer. What the other modules keep from someone is kept here too (see reads.ts): who gave
// anonymous feedback (left out of "given"); feedback given unasked that its author did not share with the manager chain
// (counted only for a caller in that chain who may open it); and, for the caller and for an admin viewing as them, the
// feedback about themself and their own review stage.
import { WS_INSIGHTS_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, notFound, type WsRoute } from '../core/index.ts';
import { buildOverview } from './figures.ts';
import { readFigures, reachOf } from './reads.ts';

export const insightsEndpoints: readonly WsRoute[] = [
  endpoint(WS_INSIGHTS_ENDPOINTS['API-350'], async (ctx, { query }) => {
    const reach = await reachOf(ctx);
    if (reach === null) throw notFound('insights_no_reach');
    const department = query.department ?? null;
    const raw = await readFigures(ctx, department);
    return buildOverview(raw, reach, department, ctx.today);
  }),
];
