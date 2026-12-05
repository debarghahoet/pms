// org (08 §3.4 with §A1.2): people, departments, pods, reporting lines and manager-kept team changes.
// D10: no sync. People come from HR's go-live load (`import_batch` kind 'people') and from managers'
// team changes; each row says which wrote it (`import_batch_id` or `team_change_id`, never both).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, fk, flag, isDate, std, withoutRowid } from './_table.ts';
import { EMPLOYMENT_TYPE, ORG_UNIT_KIND, ORG_UNIT_SOURCE, PERSON_CREATED_VIA, PERSON_STATUS } from './enums.ts';

export const orgUnit = sqliteTable(
  'org_unit',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ORG_UNIT_KIND }).notNull(),
    name: text('name').notNull(),
    parentId: text('parent_id').references(fk('org_unit')),
    hrSystemId: text('hr_system_id').unique('uq_org_unit_hr_system_id'), // NULL for pods and the company root
    source: text('source', { enum: ORG_UNIT_SOURCE }).notNull(),
    archived: flag('archived').notNull().default(false),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('org_unit_name', sql`length(${t.name}) BETWEEN 1 AND 120`),
    check('org_unit_pod_is_app', sql`${t.kind} <> 'pod' OR ${t.source} = 'app'`), // pods are platform-owned (D10)
    check('org_unit_parent', sql`${t.kind} = 'company' OR ${t.parentId} IS NOT NULL`),
    index('ix_org_unit_parent').on(t.parentId, t.kind),
  ],
);

export const person = sqliteTable(
  'person',
  {
    id: text('id').primaryKey(),
    hrSystemId: text('hr_system_id').unique('uq_person_hr_system_id'), // the HR system's id from the load; NULL for a manager's joiner until a load matches them
    employeeNumber: text('employee_number').unique('uq_person_employee_number'),
    workEmail: text('work_email').notNull(),
    displayName: text('display_name').notNull(),
    designation: text('designation'), // as shown
    designationKey: text('designation_key'), // trimmed, case-folded: eligibility and the profile default (D36)
    departmentId: text('department_id').references(fk('org_unit')), // current; history in person_org_unit
    employmentType: text('employment_type', { enum: EMPLOYMENT_TYPE }).notNull(),
    joinedOn: bizDate('joined_on'),
    exitedOn: bizDate('exited_on'),
    onNoticeSince: bizDate('on_notice_since'),
    status: text('status', { enum: PERSON_STATUS }).notNull(),
    suspended: flag('suspended').notNull().default(false), // kill switch (AZ-20)
    sourceHash: text('source_hash'), // SHA-256 of the fields mapped from the HR system's export
    createdVia: text('created_via', { enum: PERSON_CREATED_VIA }).notNull(), // 'bootstrap' only under §A6 question 1 (a)
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('person_work_email', sql`${t.workEmail} = lower(${t.workEmail}) AND instr(${t.workEmail}, '@') > 1`),
    check('person_display_name', sql`length(${t.displayName}) BETWEEN 1 AND 120`),
    isDate(t.joinedOn),
    isDate(t.exitedOn),
    isDate(t.onNoticeSince),
    check('person_exited', sql`${t.status} <> 'exited' OR ${t.exitedOn} IS NOT NULL`),
    check('person_on_notice', sql`${t.status} <> 'on_notice' OR ${t.onNoticeSince} IS NOT NULL`),
    uniqueIndex('ux_person_email').on(t.workEmail),
    index('ix_person_department').on(t.departmentId, t.status),
    index('ix_person_name').on(t.displayName), // the person picker's prefix search (LL-16, D85)
  ],
);

/** Today's primary graph only (07 §5.6); history reads reporting_line. */
export const orgAncestor = withoutRowid(
  sqliteTable(
    'org_ancestor',
    {
      ancestorId: text('ancestor_id').notNull().references(fk('person')),
      descendantId: text('descendant_id').notNull().references(fk('person')),
      depth: integer('depth').notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.ancestorId, t.descendantId] }),
      check('org_ancestor_depth', sql`${t.depth} >= 0`),
      check('org_ancestor_self', sql`(${t.depth} = 0) = (${t.ancestorId} = ${t.descendantId})`), // every person has a depth-0 self row
      index('ix_org_ancestor_desc').on(t.descendantId, t.depth),
    ],
  ),
);
