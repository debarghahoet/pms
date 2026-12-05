// The schema (08 §3 with §A1), one file per module. drizzle-kit reads this file (drizzle.config.ts), and
// dal/ imports tables from here or from a module's file. Registering every module lets `fk()` resolve
// foreign keys across files without the files importing one another.
import { registerTables } from './_table.ts';
import * as org from './org.ts';
import * as platform from './platform.ts';

registerTables(platform, org);

export { WITHOUT_ROWID } from './_table.ts';
export * from './org.ts';
export * from './platform.ts';
