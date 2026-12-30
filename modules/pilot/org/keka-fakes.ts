// Test only: a fake Keka (token endpoint and API) behind `fetch`, and the system's context. Synthetic people only.
import type { WsContext } from '@pms/workspace';

export const KEKA_ENV = {
  KEKA_CLIENT_ID: 'client-id-test',
  KEKA_CLIENT_SECRET: 'client-secret-test',
  KEKA_API_KEY: 'api-key-test',
  KEKA_COMPANY_URL: 'https://acme.keka.com',
} as const;

export interface FakeKeka {
  readonly fetch: typeof fetch;
  /** Every request as "METHOD url" (no headers or bodies, which carry secrets). */
  readonly calls: string[];
  readonly tokenBodies: string[];
  readonly authHeaders: string[];
  /** Employees by id; a missing id answers 404. */
  readonly employees: Map<string, Record<string, unknown>>;
  departments: Record<string, unknown>[];
  /** Employees for the list endpoint, in pages of 200 (the fake honours pageNumber). */
  list: Record<string, unknown>[];
  tokenExpiresIn: number;
  /** Statuses to answer the next API calls with, before behaving. */
  queue: { status: number; headers?: Record<string, string> }[];
  tokenCount(): number;
}

export function fakeKeka(): FakeKeka {
  let tokens = 0;
  const state: FakeKeka = {
    calls: [],
    tokenBodies: [],
    authHeaders: [],
    employees: new Map(),
    departments: [],
    list: [],
    tokenExpiresIn: 86400,
    queue: [],
    tokenCount: () => tokens,
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      state.calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === 'https://login.keka.com/connect/token') {
        tokens += 1;
        state.tokenBodies.push(String(init?.body ?? ''));
        return Response.json({ access_token: `token-${tokens}`, expires_in: state.tokenExpiresIn, token_type: 'Bearer' });
      }
      state.authHeaders.push(String((init?.headers as Record<string, string> | undefined)?.Authorization ?? ''));
      const next = state.queue.shift();
      if (next !== undefined) return new Response('{}', { status: next.status, ...(next.headers === undefined ? {} : { headers: next.headers }) });
      const u = new URL(url);
      const page = (rows: Record<string, unknown>[]): Response => {
        const n = Number(u.searchParams.get('pageNumber') ?? '1');
        const size = Number(u.searchParams.get('pageSize') ?? '200');
        return Response.json({ data: rows.slice((n - 1) * size, n * size), pageNumber: n, pageSize: size, totalPages: Math.max(1, Math.ceil(rows.length / size)), totalRecords: rows.length });
      };
      if (u.pathname === '/api/v1/hris/departments') return page(state.departments);
      if (u.pathname === '/api/v1/hris/employees') return page(state.list);
      const m = /^\/api\/v1\/hris\/employees\/(.+)$/.exec(u.pathname);
      if (m?.[1] !== undefined) {
        const found = state.employees.get(decodeURIComponent(m[1]));
        return found === undefined ? new Response('{}', { status: 404 }) : Response.json({ data: found });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch,
  };
  return state;
}

/** A Keka employee in the shape the reader expects (Keka's documented fields; the status per the reader's assumption). */
export function kekaEmployee(
  id: string,
  o: { email?: string; name?: string; department?: string; reportsTo?: string; relieved?: boolean; title?: string; joined?: string; workerType?: number; timeType?: number; inProbation?: boolean; code?: string | null } = {},
): Record<string, unknown> {
  return {
    id,
    email: o.email ?? `${id.toLowerCase()}@synthetic.example`,
    displayName: o.name ?? `Keka Person ${id}`,
    jobTitle: { identifier: 'jt', title: o.title ?? 'Engineer' },
    // the company code; `code: null` is a Keka record without one
    ...(o.code === null ? {} : { employeeNumber: o.code ?? `SYN-${id}` }),
    // Keka's EmployeeProfile has no department field: the department is one of `groups` ({id, title, groupType}, the type an
    // unlabelled integer), among others such as a location.
    groups:
      o.department === undefined
        ? []
        : [
            { id: 'kg-loc', title: 'Pune', groupType: 3 },
            { id: `kd-${o.department}`, title: o.department, groupType: 1 },
          ],
    ...(o.reportsTo === undefined ? {} : { reportsTo: { id: o.reportsTo, firstName: 'X', lastName: 'Y', email: `${o.reportsTo.toLowerCase()}@synthetic.example` } }),
    employmentStatus: o.relieved === true ? 1 : 0,
    workerType: o.workerType ?? 1,
    timeType: o.timeType ?? 1,
    ...(o.inProbation === undefined ? {} : { inProbation: o.inProbation }),
    joiningDate: o.joined ?? '2025-03-01T00:00:00',
  };
}

/** The system's context (an admin with no person ref and no session), built from a test person's. */
export function asSystem(ctx: WsContext, env: Readonly<Record<string, unknown>> = KEKA_ENV): WsContext {
  return { ...ctx, env: { ...ctx.env, ...env }, actor: { personId: 'system-keka', isAdmin: true, personRef: null } };
}
