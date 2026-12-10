// @vitest-environment node
// Every table is built the same way (ui-standards, Table and rule 1.7): the kit's DataTable, in the one-line mode it has by default, at 44 a row
// (or 32, compact). Read from the source of every file that makes a table, so a table added later cannot opt out: none turns the one-line mode off,
// none asks for the 48 `control` density, and no table's cells are built from `Words`, the pair of lines one above the other that made rows 54
// to 72 high. A second line of meta goes in the drawer the row opens; a fact needed to compare rows is a column of its own.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SPA = join(dirname(fileURLToPath(import.meta.url)), '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) ? [path] : [];
  });
}

/** The files that make a table: they name the kit's DataTable or its column type. */
const TABLE_FILES = sources(SPA)
  .filter((path) => /\bDataTable\b|\bDataTableColumn\b/.test(readFileSync(path, 'utf8')))
  .map((path) => ({ file: relative(SPA, path), text: readFileSync(path, 'utf8') }));

describe('Tables', () => {
  it('finds the tables of every area', () => {
    const files = TABLE_FILES.map((entry) => entry.file);
    for (const expected of ['areas/goals/list/GoalsTable.tsx', 'areas/targets/list/TeamTable.tsx', 'areas/reviews/team/TeamTable.tsx', 'areas/one-on-ones/list/columns.tsx', 'areas/people/list/adminColumns.tsx']) expect(files).toContain(expected);
    expect(TABLE_FILES.length).toBeGreaterThanOrEqual(25);
  });

  it('never turns the one-line mode off', () => {
    expect(TABLE_FILES.filter((entry) => /truncate=\{false\}|truncate:\s*false/.test(entry.text)).map((entry) => entry.file)).toEqual([]);
  });

  it('uses the standard rows only: regular (44) or compact (32), never the 48 control density', () => {
    expect(TABLE_FILES.filter((entry) => /density=["{']*control|density:\s*'control'/.test(entry.text) || /'regular' \| 'compact' \| 'control'/.test(entry.text)).map((entry) => entry.file)).toEqual([]);
  });

  it('builds no cell from a stack of lines (Words)', () => {
    expect(TABLE_FILES.filter((entry) => /import\s*\{[^}]*\bWords\b[^}]*\}/.test(entry.text)).map((entry) => entry.file)).toEqual([]);
  });
});
