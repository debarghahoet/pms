// Test only: reads the TOML that apps/pms-web/wrangler.toml uses, for tests 4a and 4b (08 §A4.1a). It fails closed:
// a line it doesn't understand throws, so a config it can't read fails the tests instead of passing them. Covers
// tables, arrays of tables, comments, and keys whose values are strings, numbers, booleans, one-line arrays and
// one-line inline tables.

export type TomlValue = string | number | boolean | TomlValue[] | TomlTable;
export interface TomlTable {
  [key: string]: TomlValue;
}

const BARE_KEY = /^[A-Za-z0-9_-]+$/;
const HEADER = /^\[([A-Za-z0-9_.-]+)\]$/;
const ARRAY_HEADER = /^\[\[([A-Za-z0-9_.-]+)\]\]$/;
const STRING = /^"(?:[^"\\]|\\.)*"$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;

function fail(line: number, why: string): never {
  throw new Error(`TOML line ${line}: ${why}`);
}

/** The line without its comment: `#` outside a string starts one. */
function code(line: string): string {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && quoted) i++;
    else if (ch === '"') quoted = !quoted;
    else if (ch === '#' && !quoted) return line.slice(0, i);
  }
  return line;
}

/** Splits at top-level commas, outside strings, brackets and braces. */
function items(body: string, line: number): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '\\') i++;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(body.slice(start, i));
      start = i + 1;
    }
  }
  if (quoted || depth !== 0) fail(line, 'unbalanced value');
  const last = body.slice(start);
  if (last.trim() !== '') out.push(last);
  return out.map((s) => s.trim());
}

function value(text: string, line: number): TomlValue {
  const v = text.trim();
  if (STRING.test(v)) return JSON.parse(v) as string;
  if (v === 'true' || v === 'false') return v === 'true';
  if (NUMBER.test(v)) return Number(v);
  if (v.startsWith('[') && v.endsWith(']')) return items(v.slice(1, -1), line).map((s) => value(s, line));
  if (v.startsWith('{') && v.endsWith('}')) {
    const table: TomlTable = {};
    for (const pair of items(v.slice(1, -1), line)) assign(table, pair, line);
    return table;
  }
  return fail(line, 'value not understood');
}

function assign(table: TomlTable, pair: string, line: number): void {
  const eq = pair.indexOf('=');
  if (eq < 1) fail(line, 'expected key = value');
  const key = pair.slice(0, eq).trim();
  if (!BARE_KEY.test(key)) fail(line, 'key not understood');
  if (Object.hasOwn(table, key)) fail(line, `duplicate key ${key}`);
  table[key] = value(pair.slice(eq + 1), line);
}

function child(parent: TomlTable, key: string, line: number): TomlTable {
  const found = parent[key];
  if (found === undefined) {
    const made: TomlTable = {};
    parent[key] = made;
    return made;
  }
  if (Array.isArray(found)) {
    const last = found.at(-1);
    if (typeof last !== 'object' || last === null || Array.isArray(last)) fail(line, `${key} is not a table`);
    return last;
  }
  if (typeof found !== 'object') fail(line, `${key} is not a table`);
  return found;
}

export function parseToml(text: string): TomlTable {
  const root: TomlTable = {};
  let current = root;
  for (const [i, raw] of text.split('\n').entries()) {
    const line = i + 1;
    const src = code(raw).trim();
    if (src === '') continue;
    const many = ARRAY_HEADER.exec(src);
    const one = many ? null : HEADER.exec(src);
    if (many || one) {
      const path = (many?.[1] ?? one?.[1] ?? '').split('.');
      const last = path.pop() ?? fail(line, 'empty table name');
      let parent = root;
      for (const key of path) parent = child(parent, key, line);
      if (many) {
        const list = parent[last] ?? [];
        if (!Array.isArray(list)) fail(line, `${last} is not an array of tables`);
        const made: TomlTable = {};
        list.push(made);
        parent[last] = list;
        current = made;
      } else {
        if (Object.hasOwn(parent, last)) fail(line, `table ${last} defined twice`);
        current = child(parent, last, line);
      }
      continue;
    }
    assign(current, src, line);
  }
  return root;
}
