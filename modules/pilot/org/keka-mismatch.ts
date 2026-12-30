// The open mismatches HR admins see (`pilot_keka_mismatch`): one per Keka employee and kind. An import or a webhook writes only what
// changed, so a second run writes nothing; what it no longer finds is cleared. API-415 lists them. Nothing here touches a person.
import { PILOT_KEKA_MISMATCHES_MAX, type PilotKekaMismatch, type PilotKekaMismatchKind, type PilotKekaMismatches } from '@pms/contracts/api';
import { forbidden, prepare, type Stmt, wsRead, type WsContext } from '@pms/workspace';
import type { KekaEmployee } from './keka-employee.ts';
import type { MatchFinding } from './keka-match.ts';

export interface MismatchRow {
  readonly hr_system_id: string;
  readonly kind: string;
  readonly person_id: string | null;
  readonly display_name: string;
  readonly keka_code: string | null;
  readonly keka_email: string | null;
}

const COLUMNS = 'hr_system_id, kind, person_id, display_name, keka_code, keka_email';

export const mismatchRowsStmt = (ctx: WsContext, hrSystemId?: string): Stmt =>
  hrSystemId === undefined
    ? prepare(ctx.db, `SELECT ${COLUMNS} FROM pilot_keka_mismatch`)
    : prepare(ctx.db, `SELECT ${COLUMNS} FROM pilot_keka_mismatch WHERE hr_system_id = :h`, { h: hrSystemId });

export const clearMismatchStmt = (ctx: WsContext, hrSystemId: string, kind: string): Stmt =>
  prepare(ctx.db, 'DELETE FROM pilot_keka_mismatch WHERE hr_system_id = :h AND kind = :k', { h: hrSystemId, k: kind });

/** What brings the stored rows of one Keka employee (`stored`) to what was found now; empty when nothing differs. */
export function mismatchStmts(ctx: WsContext, emp: Pick<KekaEmployee, 'id' | 'displayName' | 'employeeNumber' | 'email'>, found: readonly MatchFinding[], stored: readonly MismatchRow[]): Stmt[] {
  const hrSystemId = emp.id.slice(0, 100);
  const name = (emp.displayName ?? '').slice(0, 200);
  const email = emp.email === null ? null : emp.email.slice(0, 254);
  const out: Stmt[] = stored.filter((row) => !found.some((f) => f.kind === row.kind)).map((row) => clearMismatchStmt(ctx, hrSystemId, row.kind));
  for (const f of found) {
    const old = stored.find((row) => row.kind === f.kind);
    if (old !== undefined && old.person_id === f.personId && old.display_name === name && old.keka_code === emp.employeeNumber && old.keka_email === email) continue;
    out.push(
      prepare(
        ctx.db,
        `INSERT INTO pilot_keka_mismatch (${COLUMNS}, found_at) VALUES (:h, :k, :p, :name, :code, :email, :now)
         ON CONFLICT (hr_system_id, kind) DO UPDATE SET person_id = excluded.person_id, display_name = excluded.display_name,
           keka_code = excluded.keka_code, keka_email = excluded.keka_email`,
        { h: hrSystemId, k: f.kind, p: f.personId, name, code: emp.employeeNumber, email, now: ctx.now },
      ),
    );
  }
  return out;
}

/** API-415: admins only; nobody else ever learns of a mismatch. */
export async function listKekaMismatches(ctx: WsContext): Promise<PilotKekaMismatches> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const [rows, count] = await wsRead(ctx, [
    prepare(
      ctx.db,
      `SELECT m.hr_system_id, m.kind, m.person_id, p.display_name AS person_name, m.display_name, m.keka_code, m.keka_email, m.found_at
         FROM pilot_keka_mismatch m LEFT JOIN person p ON p.id = m.person_id ORDER BY m.found_at, m.hr_system_id, m.kind LIMIT :max`,
      { max: PILOT_KEKA_MISMATCHES_MAX },
    ),
    prepare(ctx.db, 'SELECT COUNT(*) AS n FROM pilot_keka_mismatch'),
  ]);
  const items = (rows ?? []).map((r): PilotKekaMismatch => {
    const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
    return {
      hrSystemId: String(r.hr_system_id),
      kind: r.kind as PilotKekaMismatchKind,
      personId: text(r.person_id),
      personName: text(r.person_name),
      kekaName: String(r.display_name),
      kekaCode: text(r.keka_code),
      kekaEmail: text(r.keka_email),
      foundAt: String(r.found_at),
    };
  });
  return { items, total: Number(count?.[0]?.n ?? 0) };
}
