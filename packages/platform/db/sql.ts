// The `:name` placeholder compiler (08 §1.1, WI-LL-04). SQL in the design and in dal/ uses `:name`
// for readability; D1's bind() takes ordered `?NNN` parameters, so each distinct name becomes one
// numbered parameter, in order of first use, and a repeated name reuses its number. Placeholders inside
// string literals, quoted identifiers and comments are left alone ('idem:' || :actorRef works).
import { AppError } from '../errors/index.ts';

/** What D1 binds: booleans become 1 and 0. `undefined` is refused, as D1 refuses it. */
export type SqlValue = string | number | boolean | null;
export type SqlParams = Readonly<Record<string, SqlValue>>;

/** D1's limit on bound parameters per statement (08 §1.2, LL-14). */
export const MAX_BINDS = 100;

export interface CompiledSql {
  readonly sql: string;
  /** Parameter names in `?NNN` order: names[0] is ?1. */
  readonly names: readonly string[];
}

const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const CACHE_LIMIT = 500;
const cache = new Map<string, CompiledSql>();

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

/** The index just past a quoted run starting at `start`; a doubled quote is an escaped quote. */
function endOfQuoted(text: string, start: number, close: string): number {
  for (let j = start + 1; j < text.length; j++) {
    if (text[j] !== close) continue;
    if (close !== ']' && text[j + 1] === close) j++;
    else return j + 1;
  }
  throw bug('sql_unterminated_quote');
}

export function compileNamed(text: string): CompiledSql {
  const hit = cache.get(text);
  if (hit) return hit;
  let out = '';
  const names: string[] = [];
  const numbers = new Map<string, number>();
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? '';
    const next = text[i + 1] ?? '';
    let end = i + 1;
    if (ch === "'" || ch === '"' || ch === '`') end = endOfQuoted(text, i, ch);
    else if (ch === '[') end = endOfQuoted(text, i, ']');
    else if (ch === '-' && next === '-') {
      const newline = text.indexOf('\n', i);
      end = newline === -1 ? text.length : newline;
    } else if (ch === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2);
      if (close === -1) throw bug('sql_unterminated_comment');
      end = close + 2;
    } else if (ch === '?' || ((ch === '@' || ch === '$') && /[A-Za-z_]/.test(next))) {
      throw bug('sql_positional_or_unsupported_parameter'); // one style per statement: `:name`
    } else if (ch === ':') {
      NAME.lastIndex = i + 1;
      const m = NAME.exec(text);
      if (m) {
        const name = m[0];
        let n = numbers.get(name);
        if (n === undefined) {
          names.push(name);
          n = names.length;
          numbers.set(name, n);
        }
        out += `?${n}`;
        i = NAME.lastIndex;
        continue;
      }
    }
    out += text.slice(i, end);
    i = end;
  }
  if (names.length > MAX_BINDS) throw bug('sql_too_many_params');
  const compiled: CompiledSql = { sql: out, names };
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(text, compiled);
  return compiled;
}

/** Values in `?NNN` order. Every name must have a value and every value a name, so typos fail fast. */
export function bindValues(compiled: CompiledSql, params: SqlParams): SqlValue[] {
  const values = compiled.names.map((name) => {
    const v = Object.hasOwn(params, name) ? params[name] : undefined;
    if (v === undefined) throw bug(`sql_param_missing:${name}`);
    if (typeof v === 'number' && !Number.isFinite(v)) throw bug(`sql_param_not_finite:${name}`);
    return v;
  });
  for (const key of Object.keys(params)) {
    if (!compiled.names.includes(key)) throw bug(`sql_param_unused:${key}`);
  }
  return values;
}

/** A D1 statement from SQL with `:name` placeholders. */
export function prepare(db: D1Database, text: string, params: SqlParams = {}): D1PreparedStatement {
  const compiled = compileNamed(text);
  const values = bindValues(compiled, params);
  const stmt = db.prepare(compiled.sql);
  return values.length === 0 ? stmt : stmt.bind(...values);
}
