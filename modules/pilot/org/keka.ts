// Keka employee ingestion webhook (D10 pilot exception; D-P5 override-respecting) and event log read (API-400).
// - Authenticated by KEKA_WEBHOOK_SECRET via either HMAC-SHA256 header (`x-keka-signature`) or bearer/header secret.
// - Idempotent via `pilot_keka_event.event_id`.
// - Never overwrites fields marked in `pilot_org_override`: stores incoming value in `keka_value` so the admin UI
//   can surface the divergence and let the admin reset to Keka when ready.
// - Applies the D-P3 slash-and-reparent rule automatically on `employee.exited` / `employee.deleted`.
import type { PilotKekaEventItem, PilotKekaEventStatus, PilotOverrideField } from '@pms/contracts/api';
import { normalEmail } from '@pms/access';
import { uuid } from '@pms/platform/ids';
import {
  buildSlashPlan,
  forbidden,
  prepare,
  type Stmt,
  wsAll,
  wsFirst,
  wsWrite,
  type WsContext,
} from '@pms/workspace';
import { managerUpdateStmts, unitAssignStmts } from './assign.ts';

export interface KekaWebhookPayload {
  eventId?: string;
  eventType?: string;
  employee?: {
    id?: string;
    employeeNumber?: string;
    email?: string;
    displayName?: string;
    designation?: string;
    department?: string;
    departmentId?: string;
    managerId?: string;
    managerEmail?: string;
    employmentType?: 'employee' | 'intern' | 'contract';
    joinedOn?: string;
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyKekaSignature(secret: string, rawBody: string, headers: Headers): Promise<boolean> {
  if (!secret || secret.length < 16) return false;
  const sigHeader = (headers.get('x-keka-signature') ?? '').replace(/^sha256=/i, '').trim().toLowerCase();
  if (sigHeader) {
    const expected = await hmacSha256Hex(secret, rawBody);
    return timingSafeEqual(sigHeader, expected);
  }
  const direct = headers.get('x-keka-webhook-secret') ?? headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (direct) return timingSafeEqual(direct.trim(), secret);
  return false;
}

function recordOverrideKekaValue(ctx: WsContext, personId: string, field: PilotOverrideField, value: string): Stmt {
  return prepare(
    ctx.db,
    `UPDATE pilot_org_override SET keka_value = :val, updated_at = :now, version = version + 1 WHERE person_id = :p AND field = :field`,
    { p: personId, field, val: value.slice(0, 200), now: ctx.now },
  );
}

export async function ingestKekaWebhook(
  ctx: WsContext,
  rawBody: string,
  payload: KekaWebhookPayload,
): Promise<{ status: PilotKekaEventStatus | 'duplicate'; eventId: string; summary: string }> {
  const eventType = (payload.eventType ?? 'unknown').trim().toLowerCase();
  const emp = payload.employee ?? {};
  const hrSystemId = emp.id ? String(emp.id).trim() : null;
  const eventId = (payload.eventId && String(payload.eventId).trim()) || `sha256:${await sha256Hex(rawBody)}`;

  const existingEvent = await wsFirst<{ id: string }>(ctx, `SELECT id FROM pilot_keka_event WHERE event_id = :eid`, { eid: eventId });
  if (existingEvent !== null) {
    return { status: 'duplicate', eventId, summary: 'Already processed' };
  }

  let status: PilotKekaEventStatus = 'needs_review';
  let summary = `Unhandled event: ${eventType}`;
  const details: Record<string, unknown> = {};
  const stmts: Stmt[] = [];

  try {
    // Match existing person by Keka hr_system_id first, then work email.
    const email = emp.email ? normalEmail(emp.email) : null;
    let person = hrSystemId
      ? await wsFirst<{ id: string; status: string; department_id: string | null }>(ctx, `SELECT id, status, department_id FROM person WHERE hr_system_id = :hid`, { hid: hrSystemId })
      : null;
    if (person === null && email !== null) {
      person = await wsFirst<{ id: string; status: string; department_id: string | null }>(ctx, `SELECT id, status, department_id FROM person WHERE work_email = :email`, { email });
    }

    if (eventType === 'employee.exited' || eventType === 'employee.deleted') {
      if (person === null) {
        status = 'needs_review';
        summary = 'Exit event did not match any person';
      } else if (person.status === 'exited') {
        status = 'applied';
        summary = 'Person already exited';
      } else {
        const plan = await buildSlashPlan(ctx, person.id);
        stmts.push(
          prepare(ctx.db, `UPDATE person SET status = 'exited', exited_on = :today, updated_at = :now, version = version + 1 WHERE id = :id`, {
            id: person.id,
            today: ctx.today,
            now: ctx.now,
          }),
          prepare(
            ctx.db,
            `UPDATE employment_period SET exited_on = CASE WHEN joined_on > :today THEN joined_on ELSE :today END WHERE person_id = :id AND exited_on IS NULL`,
            { id: person.id, today: ctx.today },
          ),
          ...plan.stmts,
        );
        status = 'applied';
        summary = plan.becameUnassigned
          ? `Exited; ${plan.reportIds.length} report(s) became unassigned`
          : `Exited; ${plan.reportIds.length} report(s) shifted up`;
        details.reparentedCount = plan.reportIds.length;
        details.becameUnassigned = plan.becameUnassigned;
      }
    } else if (eventType === 'employee.created' || eventType === 'employee.updated') {
      // Load overrides if updating an existing person.
      const overrides = new Set<string>();
      if (person !== null) {
        const rows = await wsAll<{ field: string }>(ctx, `SELECT field FROM pilot_org_override WHERE person_id = :p`, { p: person.id });
        for (const r of rows) overrides.add(r.field);
      }

      const applied: string[] = [];
      const skippedOverrides: string[] = [];

      // Resolve department if provided
      let resolvedDeptId: string | null = null;
      const deptKey = emp.departmentId ?? emp.department ?? null;
      if (deptKey) {
        const dRow = await wsFirst<{ id: string }>(
          ctx,
          `SELECT id FROM org_unit WHERE kind = 'department' AND archived = 0 AND (hr_system_id = :k OR id = :k OR lower(name) = lower(:k)) LIMIT 1`,
          { k: deptKey },
        );
        resolvedDeptId = dRow?.id ?? null;
      }

      // Resolve manager if provided
      let resolvedManagerId: string | null = null;
      if (emp.managerId || emp.managerEmail) {
        const mRow = emp.managerId
          ? await wsFirst<{ id: string }>(ctx, `SELECT id FROM person WHERE hr_system_id = :m AND status IN ('active','on_notice') AND suspended = 0`, { m: emp.managerId })
          : await wsFirst<{ id: string }>(ctx, `SELECT id FROM person WHERE work_email = :m AND status IN ('active','on_notice') AND suspended = 0`, { m: normalEmail(emp.managerEmail!) });
        resolvedManagerId = mRow?.id ?? null;
      }

      if (person === null) {
        if (!email || !emp.displayName) {
          status = 'needs_review';
          summary = 'Create event missing email or displayName';
        } else {
          const newId = uuid();
          const desig = emp.designation?.trim() || null;
          const empType = emp.employmentType ?? 'employee';
          stmts.push(
            prepare(
              ctx.db,
              `INSERT INTO person (id, hr_system_id, employee_number, work_email, display_name, designation, designation_key, department_id, employment_type, joined_on, status, suspended, created_via, created_at, updated_at, version)
               VALUES (:id, :hid, :empNo, :email, :name, :desig, :dkey, :dept, :etype, :joined, 'active', 0, 'load', :now, :now, 1)`,
              {
                id: newId,
                hid: hrSystemId,
                empNo: emp.employeeNumber ?? null,
                email,
                name: emp.displayName.trim().slice(0, 120),
                desig,
                dkey: desig ? desig.toLowerCase() : null,
                dept: resolvedDeptId,
                etype: empType,
                joined: emp.joinedOn ?? ctx.today,
                now: ctx.now,
              },
            ),
            prepare(
              ctx.db,
              `INSERT INTO employment_period (id, person_id, joined_on, created_at) VALUES (:id, :p, :joined, :now)`,
              { id: uuid(), p: newId, joined: emp.joinedOn ?? ctx.today, now: ctx.now },
            ),
            prepare(ctx.db, `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:p, :p, 0)`, { p: newId }),
          );
          applied.push('person');
          if (resolvedDeptId !== null) {
            stmts.push(...unitAssignStmts(ctx, newId, 'department', resolvedDeptId, 'load'));
            applied.push('department');
          }
          if (resolvedManagerId !== null) {
            stmts.push(...managerUpdateStmts(ctx, newId, resolvedManagerId, 'load'));
            applied.push('manager');
          } else if (emp.managerId || emp.managerEmail) {
            details.unresolvedManager = true;
          }
          status = details.unresolvedManager ? 'needs_review' : 'applied';
          summary = status === 'applied' ? 'Created employee from Keka' : 'Created employee; manager unresolved';
        }
      } else {
        // Existing person: apply non-overridden fields, record skipped Keka values for overridden ones.
        if (hrSystemId !== null) {
          stmts.push(prepare(ctx.db, `UPDATE person SET hr_system_id = COALESCE(hr_system_id, :hid), updated_at = :now, version = version + 1 WHERE id = :p AND hr_system_id IS NULL`, { hid: hrSystemId, now: ctx.now, p: person.id }));
        }
        if (emp.designation !== undefined) {
          if (overrides.has('designation')) {
            stmts.push(recordOverrideKekaValue(ctx, person.id, 'designation', emp.designation));
            skippedOverrides.push('designation');
          } else {
            const val = emp.designation.trim();
            stmts.push(prepare(ctx.db, `UPDATE person SET designation = :d, designation_key = :k, updated_at = :now, version = version + 1 WHERE id = :p`, { d: val || null, k: val ? val.toLowerCase() : null, now: ctx.now, p: person.id }));
            applied.push('designation');
          }
        }
        if (deptKey) {
          if (overrides.has('department')) {
            stmts.push(recordOverrideKekaValue(ctx, person.id, 'department', deptKey));
            skippedOverrides.push('department');
          } else if (resolvedDeptId !== null && resolvedDeptId !== person.department_id) {
            stmts.push(
              prepare(ctx.db, `UPDATE person SET department_id = :dept, updated_at = :now, version = version + 1 WHERE id = :p`, { dept: resolvedDeptId, now: ctx.now, p: person.id }),
              ...unitAssignStmts(ctx, person.id, 'department', resolvedDeptId, 'load'),
            );
            applied.push('department');
          } else if (resolvedDeptId === null) {
            details.unresolvedDepartment = true;
          }
        }
        if (emp.managerId || emp.managerEmail) {
          const rawMgr = emp.managerId ?? emp.managerEmail!;
          if (overrides.has('manager')) {
            stmts.push(recordOverrideKekaValue(ctx, person.id, 'manager', rawMgr));
            skippedOverrides.push('manager');
          } else if (resolvedManagerId !== null && resolvedManagerId !== person.id) {
            stmts.push(...managerUpdateStmts(ctx, person.id, resolvedManagerId, 'load'));
            applied.push('manager');
          } else if (resolvedManagerId === null) {
            details.unresolvedManager = true;
          }
        }
        details.applied = applied;
        details.skippedOverrides = skippedOverrides;
        if (details.unresolvedDepartment || details.unresolvedManager) status = 'needs_review';
        else if (skippedOverrides.length > 0 && applied.length === 0) status = 'skipped_override';
        else status = 'applied';
        summary = `Updated (${applied.length} applied, ${skippedOverrides.length} overridden)`;
      }
    }
  } catch (err) {
    status = 'failed';
    summary = (err instanceof Error ? err.message : 'Ingestion failed').slice(0, 290);
    stmts.length = 0;
  }

  stmts.push(
    prepare(
      ctx.db,
      `INSERT INTO pilot_keka_event (id, event_id, event_type, hr_system_id, status, summary, details_json, received_at, processed_at)
       VALUES (:id, :eid, :etype, :hid, :status, :summary, :details, :now, :now)`,
      {
        id: uuid(),
        eid: eventId,
        etype: eventType.slice(0, 80),
        hid: hrSystemId,
        status,
        summary: summary.slice(0, 300),
        details: JSON.stringify(details),
        now: ctx.now,
      },
    ),
  );

  await wsWrite(ctx, stmts);
  return { status, eventId, summary };
}

export async function listKekaEvents(
  ctx: WsContext,
  filters: { status?: PilotKekaEventStatus | undefined; limit?: string | undefined },
): Promise<{ items: PilotKekaEventItem[] }> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const limit = Math.min(200, Math.max(1, Number(filters.limit ?? '50') || 50));
  const where = filters.status === undefined ? '' : 'WHERE status = :status';
  const rows = await wsAll<Record<string, unknown>>(
    ctx,
    `SELECT id, event_id, event_type, hr_system_id, status, summary, details_json, received_at, processed_at
       FROM pilot_keka_event ${where} ORDER BY received_at DESC, id DESC LIMIT :limit`,
    filters.status === undefined ? { limit } : { status: filters.status, limit },
  );
  return {
    items: rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(String(r.details_json ?? '{}'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) details = parsed as Record<string, unknown>;
      } catch {
        details = {};
      }
      return {
        id: String(r.id),
        eventId: String(r.event_id),
        eventType: String(r.event_type),
        hrSystemId: r.hr_system_id === null || r.hr_system_id === undefined ? null : String(r.hr_system_id),
        status: r.status as PilotKekaEventStatus,
        summary: String(r.summary),
        details,
        receivedAt: String(r.received_at),
        processedAt: r.processed_at === null || r.processed_at === undefined ? null : String(r.processed_at),
      };
    }),
  };
}
