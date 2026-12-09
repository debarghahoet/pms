// The people module's endpoints (API-300 to API-312; contract packages/contracts/api/ws-people.ts).
//
// Open to everyone signed in: API-300 the directory, API-301 the departments' names, API-303 a person's page. Their
// answers hold what a colleague may know (name, designation, department, manager, direct reports), for people who have
// not left. Everything else is for an admin (the hr_admin role): a caller who is not one is refused with FORBIDDEN, since
// they can see the directory and only lack the right to administer it. A person who has left is unknown (NOT_FOUND) to
// everyone but an admin.
//
// `peopleEndpointsWith` takes the mail sender, so the tests bring a fake; the Worker's table is built with the mail API
// sender, which exists only when its bindings are set (mail.ts).
import { WS_PEOPLE_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, forbidden, notFound, toPerson, type WsContext, type WsRoute, wsRead } from '../core/index.ts';
import { addDepartment, updateDepartment } from './departments.ts';
import { type MailSender, mailSenderFrom } from './mail.ts';
import { addPerson, deactivate, invite, reactivate, setRole, updatePerson } from './person.ts';
import { adminRowStmt, departmentsStmt, directoryStmts, pageStmts, reportCountStmt, rosterStmts, toAdminRow, toCard, toDepartment } from './read.ts';
import { requireAdmin } from './rules.ts';

const C = WS_PEOPLE_ENDPOINTS;

/** What the table needs from outside: the sender for this request, or null when none is configured. */
export interface PeopleDeps {
  readonly mailer: (ctx: WsContext) => MailSender | null;
}

export const defaultPeopleDeps: PeopleDeps = { mailer: (ctx) => mailSenderFrom(ctx.env, ctx.budget) };

/** A person's page shows this many direct reports and says how many there are. */
const REPORTS_SHOWN = 200;

export function peopleEndpointsWith(deps: PeopleDeps): readonly WsRoute[] {
  return [
    // ---- open to everyone signed in ----
    endpoint(C['API-300'], async (ctx, { query }) => {
      const [page, count] = await wsRead(ctx, directoryStmts(ctx, { q: query.q, departmentId: query.departmentId }, query.limit, query.offset));
      return { items: (page ?? []).map(toCard), total: Number(count?.[0]?.n ?? 0) };
    }),

    endpoint(C['API-301'], async (ctx) => {
      const [rows] = await wsRead(ctx, [departmentsStmt(ctx)]);
      return { items: (rows ?? []).map((row) => toDepartment(row, ctx.actor.isAdmin)) };
    }),

    endpoint(C['API-303'], async (ctx, { params }) => {
      const [person, manager, reports, count] = await wsRead(ctx, pageStmts(ctx, params.id, REPORTS_SHOWN));
      const found = person?.[0];
      // Someone who has left, or is suspended, is unknown to everyone but an admin: no basis, so the same answer as for an unknown id.
      const left = found !== undefined && (found.status === 'exited' || found.suspended === 1);
      if (found === undefined || (left && !ctx.actor.isAdmin)) throw notFound('person_unknown');
      return {
        person: toPerson(found),
        manager: manager?.[0] === undefined ? null : toPerson(manager[0]),
        directReports: (reports ?? []).map(toPerson),
        reportCount: Number(count?.[0]?.n ?? 0),
        state: left ? ('deactivated' as const) : ('active' as const),
      };
    }),

    // ---- the admin's reads ----
    endpoint(C['API-302'], async (ctx, { query }) => {
      requireAdmin(ctx);
      const [page, counts] = await wsRead(ctx, rosterStmts(ctx, query, query.limit, query.offset));
      const byState: Record<string, number> = { invited: 0, active: 0, deactivated: 0 };
      for (const row of counts ?? []) byState[String(row.state)] = Number(row.n);
      const all = (byState.invited ?? 0) + (byState.active ?? 0) + (byState.deactivated ?? 0);
      return {
        items: (page ?? []).map(toAdminRow),
        total: query.state === undefined ? all : (byState[query.state] ?? 0),
        counts: { all, invited: byState.invited ?? 0, active: byState.active ?? 0, deactivated: byState.deactivated ?? 0 },
      };
    }),

    endpoint(C['API-304'], async (ctx, { params }) => {
      // A colleague may see the person (the directory) but not administer them; one who may not even see them is told nothing.
      if (!ctx.actor.isAdmin) {
        const [page] = await wsRead(ctx, pageStmts(ctx, params.id, 1));
        const found = page?.[0];
        if (found === undefined || found.status === 'exited' || found.suspended === 1) throw notFound('person_unknown');
        throw forbidden('people_admin_only');
      }
      const [row, reports] = await wsRead(ctx, [adminRowStmt(ctx, params.id), reportCountStmt(ctx, params.id)]);
      if (row?.[0] === undefined) throw notFound('person_unknown');
      return { person: toAdminRow(row[0]), reportCount: Number(reports?.[0]?.n ?? 0) };
    }),

    // ---- the admin's writes ----
    endpoint(C['API-305'], (ctx, { body }) => addPerson(ctx, body, deps.mailer(ctx))),
    endpoint(C['API-306'], (ctx, { params, body }) => updatePerson(ctx, params.id, body)),
    endpoint(C['API-307'], (ctx, { params, body }) => setRole(ctx, params.id, body.admin)),
    endpoint(C['API-308'], (ctx, { params }) => deactivate(ctx, params.id)),
    endpoint(C['API-309'], (ctx, { params }) => reactivate(ctx, params.id)),
    endpoint(C['API-310'], (ctx, { params }) => invite(ctx, params.id, deps.mailer(ctx))),
    endpoint(C['API-311'], (ctx, { body }) => addDepartment(ctx, body)),
    endpoint(C['API-312'], (ctx, { params, body }) => updateDepartment(ctx, params.id, body)),
  ];
}

export const peopleEndpoints: readonly WsRoute[] = peopleEndpointsWith(defaultPeopleDeps);
