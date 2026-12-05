// Pure helpers for the migration files (08 §13.1, D70), shared by the Node tools in db/tools and the tests.
// Every file in db/migrations separates statements with drizzle-kit's breakpoint marker, hand-written
// ones included, so a file splits without parsing SQL: trigger bodies contain semicolons.

export const BREAKPOINT = '--> statement-breakpoint';

/** The statements of one migration file, in order. */
export function splitStatements(fileText: string): string[] {
  return fileText
    .split(BREAKPOINT)
    .map((s) => s.trim())
    .filter((s) => s.replace(/^--.*$/gm, '').trim().length > 0);
}

/** `trg_<table>_version` (08 §3.14). */
export function versionTriggerName(table: string): string {
  return `trg_${table}_version`;
}

/**
 * The generated version trigger (08 §3.14, LL-02). A write sets `version = :expected + 1`; if someone else
 * wrote first, OLD.version + 1 differs and the batch aborts with `stale`, which platform/db matches (U1).
 */
export function versionTriggerSql(table: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(table)) throw new Error(`not a table name: ${table}`);
  return [
    `CREATE TRIGGER ${versionTriggerName(table)} BEFORE UPDATE ON ${table}`,
    'WHEN NEW.version IS NOT OLD.version + 1',
    "BEGIN SELECT RAISE(ABORT, 'stale'); END;",
  ].join('\n');
}

const CREATE_TABLE = /^CREATE TABLE `(?:__new_)?([a-z0-9_]+)` \(/;
const TABLE_END = /\)\s*;\s*$/;

/**
 * Adds WITHOUT ROWID to the CREATE TABLE statements of the named tables in drizzle-kit's output, including
 * the `__new_<table>` copy it writes when it rebuilds a table. drizzle-kit can't express WITHOUT ROWID (08 §3).
 * Statements already marked are left alone, so the patch is idempotent.
 */
export function addWithoutRowid(fileText: string, tables: ReadonlySet<string>): { text: string; patched: string[] } {
  const patched: string[] = [];
  const parts = fileText.split(BREAKPOINT).map((part) => {
    const lead = /^\s*/.exec(part)?.[0] ?? '';
    const body = part.slice(lead.length);
    const table = CREATE_TABLE.exec(body)?.[1];
    if (!table || !tables.has(table) || /WITHOUT ROWID\s*;\s*$/.test(body)) return part;
    if (!TABLE_END.test(body)) throw new Error(`cannot find the end of CREATE TABLE ${table}`);
    patched.push(table);
    return lead + body.replace(TABLE_END, (end) => end.replace(/\)/, ') WITHOUT ROWID'));
  });
  return { text: parts.join(BREAKPOINT), patched };
}
