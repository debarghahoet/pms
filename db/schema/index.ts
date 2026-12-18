// The schema (08 §3 with §A1), one file per module of 08 §3.2. drizzle-kit reads this file
// (drizzle.config.ts), and dal/ imports tables from here or from a module's file. Registering every
// module lets `fk()` resolve foreign keys across files without the files importing one another.
import { registerTables } from './_table.ts';
import * as access from './access.ts';
import * as audit from './audit.ts';
import * as component from './component.ts';
import * as cycle from './cycle.ts';
import * as evidence from './evidence.ts';
import * as exports from './exports.ts';
import * as goals from './goals.ts';
import * as guardrail from './guardrail.ts';
import * as imports from './imports.ts';
import * as jobs from './jobs.ts';
import * as notify from './notify.ts';
import * as org from './org.ts';
import * as pilot from './pilot.ts';
import * as platform from './platform.ts';
import * as population from './population.ts';
import * as programme from './programme.ts';
import * as record from './record.ts';
import * as reports from './reports.ts';
import * as scoring from './scoring.ts';
import * as workflow from './workflow.ts';
import * as workspace from './workspace.ts';

registerTables(
  platform,
  org,
  access,
  programme,
  population,
  cycle,
  workflow,
  record,
  scoring,
  component,
  guardrail,
  imports,
  exports,
  notify,
  jobs,
  audit,
  reports,
  goals,
  evidence,
  workspace,
  pilot,
);

export { WITHOUT_ROWID } from './_table.ts';
export * from './access.ts';
export * from './audit.ts';
export * from './component.ts';
export * from './cycle.ts';
export * from './evidence.ts';
export * from './exports.ts';
export * from './goals.ts';
export * from './guardrail.ts';
export * from './imports.ts';
export * from './jobs.ts';
export * from './notify.ts';
export * from './org.ts';
export * from './pilot.ts';
export * from './platform.ts';
export * from './population.ts';
export * from './programme.ts';
export * from './record.ts';
export * from './reports.ts';
export * from './scoring.ts';
export * from './workflow.ts';
export * from './workspace.ts';
