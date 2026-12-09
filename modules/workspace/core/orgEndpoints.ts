// API-340 and API-341 (packages/contracts/api/ws-org.ts): who the signed-in person is in the organisation, and the
// people picker. Both are open to everyone signed in: a colleague's name, designation and department are not secret.
// This file is also the worked example of docs/dev/workspace.md.
import { WS_ORG_ENDPOINTS } from '@pms/contracts/api';
import { wsRead } from './db.ts';
import { endpoint, type WsRoute } from './endpoint.ts';
import { notFound } from './errors.ts';
import { activePeople, orgMeStmts, toPerson } from './org.ts';

export const orgEndpoints: readonly WsRoute[] = [
  endpoint(WS_ORG_ENDPOINTS['API-340'], async (ctx) => {
    const [me, manager, reports] = await wsRead(ctx, orgMeStmts(ctx, ctx.actor.personId));
    const mine = me?.[0];
    if (mine === undefined) throw notFound('org_me_missing');
    const directReports = (reports ?? []).map(toPerson);
    return {
      me: toPerson(mine),
      manager: manager?.[0] === undefined ? null : toPerson(manager[0]),
      directReports,
      isAdmin: ctx.actor.isAdmin,
      isManager: directReports.length > 0,
    };
  }),

  endpoint(WS_ORG_ENDPOINTS['API-341'], async (ctx, { query }) => ({ items: await activePeople(ctx, { q: query.q }) })),
];
