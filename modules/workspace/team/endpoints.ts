// The team module's endpoints (API-360 and API-361; contract packages/contracts/api/ws-team.ts). Both are reads for the signed-in person:
// the dashboard covers the people below them, at any depth (the scope Home's team block and Insights use), and a person's page opens one of
// them, or anyone for an admin. Anyone else, and an id that is no one's, is told NOT_FOUND, the same either way, so an id cannot be probed.
// Counts, dates, names and statuses only: nothing sealed is read, and no one's words are in an answer.
import { WS_TEAM_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, invalid, notFound, type WsRoute } from '../core/index.ts';
import { isFuture, quarterOf } from '../home/period.ts';
import { buildTeam, buildTeamPerson } from './build.ts';

const C = WS_TEAM_ENDPOINTS;

export const teamEndpoints: readonly WsRoute[] = [
  // The quarter asked for (the one that holds today's IST date when none is): a later one has nothing to read, and is refused. Someone with no
  // one below them gets an empty team, which the page says in words, not an error.
  endpoint(C['API-360'], async (ctx, { query }) => {
    const quarter = query.period ?? quarterOf(ctx.today);
    if (isFuture(quarter, ctx.today)) throw invalid(['period'], 'period_in_future');
    return buildTeam(ctx, quarter);
  }),

  endpoint(C['API-361'], async (ctx, { params, query }) => {
    const quarter = query.period ?? quarterOf(ctx.today);
    if (isFuture(quarter, ctx.today)) throw invalid(['period'], 'period_in_future');
    const person = await buildTeamPerson(ctx, params.id, quarter);
    if (person === null) throw notFound('team_person_unknown');
    return person;
  }),
];
