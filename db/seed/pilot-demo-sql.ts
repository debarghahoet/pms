// The demo KPIs as one SQL file (tools/pilot-demo-kpis.mjs): the guard that keeps it on staging, the data key its sealed text needs, then
// its rows. Not the synthetic-only guard: this file is for real people. Instead it asks for the seeded HR admin persona, which only a
// staging loaded by `[seed pilot …]` holds, so it can't be applied to production.
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { seedId } from './ids.ts';
import { type DemoCounts, type DemoPerson, writePilotDemo } from './pilot-demo.ts';
import { emailOf } from './roster.ts';
import { seedSealer } from './seal.ts';
import { literal, tierStatements } from './sql.ts';

const ADMIN = 'people.hr.admin.a';

export const STAGING_ONLY_GUARD = `INSERT INTO batch_guard SELECT 'demo_staging_only' WHERE NOT EXISTS (SELECT 1 FROM person WHERE work_email = ${literal(emailOf(ADMIN))});`;

export async function pilotDemoStatements(
  people: readonly DemoPerson[],
  asOf: string,
  kek: Parameters<typeof seedSealer>[0],
): Promise<{ readonly statements: string[]; readonly counts: DemoCounts }> {
  const { writer, counts } = writePilotDemo(people, asOf, seedId('person', ADMIN));
  const sealer = await seedSealer(kek, writer.ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${asOf}T03:30:00.000Z`);
  return { statements: [STAGING_ONLY_GUARD, ...sealer.header, ...(await tierStatements(writer.ops, 'content', sealer.seal))], counts };
}

/** Staging's imported people: active, not suspended, joined, and not the seed's own synthetic ones. No names are read. Run on the Worker's own D1 in its test. */
export const IMPORTED_PEOPLE_SQL = `SELECT p.id, p.work_email AS email, p.department_id AS departmentId, d.name AS departmentName, p.joined_on AS joinedOn,
  (SELECT r.manager_person_id FROM reporting_line r WHERE r.person_id = p.id AND r.kind = 'primary' AND r.voided_at IS NULL
     AND r.valid_from <= date('now', '+330 minutes') AND (r.valid_to IS NULL OR r.valid_to > date('now', '+330 minutes')) LIMIT 1) AS managerId,
  EXISTS (SELECT 1 FROM org_unit_head h WHERE h.org_unit_id = p.department_id AND h.head_person_id = p.id AND h.valid_to IS NULL) AS isHead
  FROM person p LEFT JOIN org_unit d ON d.id = p.department_id AND d.kind = 'department' AND d.archived = 0
  WHERE p.status = 'active' AND p.suspended = 0 AND p.joined_on <= date('now', '+330 minutes') AND p.work_email NOT LIKE '%@synthetic.example'`;
