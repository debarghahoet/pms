// The file of people an admin adds in one go: parsed in the browser, never sent as a file. Columns, in this order: work
// email, name, designation, department (by name), manager's work email, and an optional company code. A header row is optional (it is recognised by
// its words), commas, tabs and semicolons separate cells (a sheet pasted from a spreadsheet is tab separated), quotes
// hold a cell that has a separator or a line break in it, and a file saved with a byte order mark reads the same.

/** The most lines one file may hold: each is a request of its own, so a bigger file is split. */
export const CSV_MAX_LINES = 500;
/** The most text read: well above 500 lines of five columns, well below a file that was not meant for this. */
export const CSV_MAX_CHARS = 200_000;

/** The template: the header row only, so the file starts from the right columns. */
export const CSV_TEMPLATE = 'Work email,Name,Designation,Department,Manager work email,Company code\r\n';

export type CsvProblem =
  | { readonly kind: 'columns' }
  | { readonly kind: 'email' }
  | { readonly kind: 'emailTwice' }
  | { readonly kind: 'name' }
  | { readonly kind: 'nameLong' }
  | { readonly kind: 'designationLong' }
  | { readonly kind: 'department'; readonly name: string }
  | { readonly kind: 'manager' }
  | { readonly kind: 'managerSelf' }
  | { readonly kind: 'codeLong' }
  | { readonly kind: 'codeTwice' };

/** One line of the file, read and checked. */
export interface CsvPerson {
  /** The line's number in the file (the header, when there is one, is line 1). */
  readonly line: number;
  readonly workEmail: string;
  readonly displayName: string;
  readonly designation: string;
  readonly departmentName: string;
  /** The department's id when the name matched one; null for no department (blank) or an unknown name (a problem). */
  readonly departmentId: string | null;
  /** The manager's work email, lower case; blank for none. */
  readonly managerEmail: string;
  /** The company code; blank for none. */
  readonly companyCode: string;
  readonly problems: readonly CsvProblem[];
}

export interface CsvRead {
  readonly people: readonly CsvPerson[];
  /** The file had more lines than `CSV_MAX_LINES`: only the first were read. */
  readonly truncated: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX = 120;
const EMAIL_MAX = 120;
const CODE_MAX = 40;

/** The separator the first line uses most, outside quotes. */
function separatorOf(text: string): string {
  const counts: Record<string, number> = { ',': 0, '\t': 0, ';': 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (Object.values(counts).some((n) => n > 0)) break;
    } else if (!quoted && ch in counts) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best !== undefined && best[1] > 0 ? best[0] : ',';
}

/** Rows of cells, as RFC 4180 reads them (quotes, doubled quotes, any line ending), with the separator found. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let touched = false; // the row has had a character or a separator, so a trailing line break is not a row
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') {
      quoted = true;
      touched = true;
    } else if (ch === separator) {
      row.push(cell);
      cell = '';
      touched = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      if (touched || cell !== '') {
        row.push(cell);
        rows.push(row);
      }
      row = [];
      cell = '';
      touched = false;
    } else {
      cell += ch;
      touched = true;
    }
  }
  if (touched || cell !== '') {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const HEADERS: readonly { readonly column: number; readonly match: RegExp }[] = [
  { column: 5, match: /company code|employee (code|number)/ },
  { column: 4, match: /manager/ },
  { column: 0, match: /e-?mail/ },
  { column: 1, match: /name/ },
  { column: 2, match: /designation|title|role/ },
  { column: 3, match: /department|team/ },
];

/** The column each of the six fields is in: by the header's words when the first row is one, otherwise in order. */
function columnsOf(header: readonly string[]): readonly number[] | null {
  const found: (number | undefined)[] = [];
  header.forEach((cell, index) => {
    const words = cell.trim().toLowerCase();
    const hit = HEADERS.find((h) => h.match.test(words));
    if (hit !== undefined && found[hit.column] === undefined) found[hit.column] = index;
  });
  if (found[0] === undefined) return null; // no email column: not a header
  return [0, 1, 2, 3, 4, 5].map((field) => found[field] ?? -1);
}

const blank = (row: readonly string[]): boolean => row.every((cell) => cell.trim() === '');

/**
 * Reads the text as a file of people against the departments that exist. Every line is checked here, so a preview can
 * say what is wrong with each before any request is made; the server checks again, and has the last word.
 */
export function readPeople(text: string, departments: readonly { readonly id: string; readonly name: string }[]): CsvRead {
  const rows = parseCsv(text.slice(0, CSV_MAX_CHARS));
  const first = rows[0];
  // a first row with an address in it is a person, not a header, whatever its words
  const mapped = first === undefined || first.some((cell) => cell.includes('@')) ? null : columnsOf(first);
  const order = mapped ?? [0, 1, 2, 3, 4, 5];
  const numbered = rows.map((row, index) => ({ row, line: index + 1 })).slice(mapped === null ? 0 : 1);
  const used = numbered.filter(({ row }) => !blank(row));
  const truncated = used.length > CSV_MAX_LINES;

  const byName = new Map(departments.map((d) => [d.name.trim().toLowerCase(), d.id]));
  const seen = new Set<string>();
  const seenCodes = new Set<string>();
  const people = used.slice(0, CSV_MAX_LINES).map(({ row, line }): CsvPerson => {
    const cell = (field: number): string => {
      const index = order[field] ?? -1;
      return index < 0 ? '' : (row[index] ?? '').trim();
    };
    const workEmail = cell(0).toLowerCase();
    const displayName = cell(1);
    const designation = cell(2);
    const departmentName = cell(3);
    const managerEmail = cell(4).toLowerCase();
    const companyCode = cell(5);
    const departmentId = departmentName === '' ? null : (byName.get(departmentName.toLowerCase()) ?? null);

    const problems: CsvProblem[] = [];
    if (row.length < 2) problems.push({ kind: 'columns' });
    if (!EMAIL.test(workEmail) || workEmail.length > EMAIL_MAX) problems.push({ kind: 'email' });
    else if (seen.has(workEmail)) problems.push({ kind: 'emailTwice' });
    seen.add(workEmail);
    if (displayName === '') problems.push({ kind: 'name' });
    else if (displayName.length > NAME_MAX) problems.push({ kind: 'nameLong' });
    if (designation.length > NAME_MAX) problems.push({ kind: 'designationLong' });
    if (departmentName !== '' && departmentId === null) problems.push({ kind: 'department', name: departmentName });
    if (managerEmail !== '' && (!EMAIL.test(managerEmail) || managerEmail.length > EMAIL_MAX)) problems.push({ kind: 'manager' });
    else if (managerEmail !== '' && managerEmail === workEmail) problems.push({ kind: 'managerSelf' });
    if (companyCode.length > CODE_MAX) problems.push({ kind: 'codeLong' });
    else if (companyCode !== '' && seenCodes.has(companyCode)) problems.push({ kind: 'codeTwice' });
    seenCodes.add(companyCode);
    return { line, workEmail, displayName, designation, departmentName, departmentId, managerEmail, companyCode, problems };
  });
  return { people, truncated };
}
