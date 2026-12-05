import { describe, expect, it } from 'vitest';
import { AppError } from '../errors/index.ts';
import { bindValues, compileNamed, MAX_BINDS } from './sql';

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? e.reason : 'other';
  }
  return undefined;
}

describe('platform/db :name compiler', () => {
  it('numbers names by first use and reuses a repeated name', () => {
    const c = compileNamed('UPDATE record SET state = :state, version = :expected + 1 WHERE id = :id AND :expected > 0');
    expect(c.sql).toBe('UPDATE record SET state = ?1, version = ?2 + 1 WHERE id = ?3 AND ?2 > 0');
    expect(c.names).toEqual(['state', 'expected', 'id']);
    expect(bindValues(c, { id: 'r1', state: 'submitted', expected: 4 })).toEqual(['submitted', 4, 'r1']);
  });

  it('leaves colons inside literals, quoted identifiers and comments alone', () => {
    const c = compileNamed(
      `INSERT INTO audit_event (dedupe_key, "odd:col", [br:col], \`bt:col\`) -- note :not_a_param
       VALUES ('idem:' || :actorRef || ':' || :idemKey, 'it''s :x', /* :nope */ :a, '03:25')`,
    );
    expect(c.names).toEqual(['actorRef', 'idemKey', 'a']);
    expect(c.sql).toContain(`'idem:' || ?1 || ':' || ?2`);
    expect(c.sql).toContain(`'it''s :x'`);
    expect(c.sql).toContain('"odd:col", [br:col], `bt:col`');
    expect(c.sql).toContain('-- note :not_a_param');
    expect(c.sql).toContain(`/* :nope */ ?3, '03:25'`);
  });

  it('accepts names with digits and underscores, and SQL with no parameters', () => {
    expect(compileNamed('SELECT :a_1, :_b2').names).toEqual(['a_1', '_b2']);
    expect(compileNamed('SELECT 1')).toEqual({ sql: 'SELECT 1', names: [] });
  });

  it('refuses positional and other parameter styles', () => {
    expect(reasonOf(() => compileNamed('SELECT * FROM t WHERE id = ?'))).toBe('sql_positional_or_unsupported_parameter');
    expect(reasonOf(() => compileNamed('SELECT * FROM t WHERE id = ?1'))).toBe('sql_positional_or_unsupported_parameter');
    expect(reasonOf(() => compileNamed('SELECT * FROM t WHERE id = @id'))).toBe('sql_positional_or_unsupported_parameter');
    expect(reasonOf(() => compileNamed('SELECT * FROM t WHERE id = $id'))).toBe('sql_positional_or_unsupported_parameter');
    expect(compileNamed("SELECT json_extract(x, '$.a') FROM t WHERE y = '?'").names).toEqual([]);
  });

  it('refuses unterminated quotes and comments', () => {
    expect(reasonOf(() => compileNamed("SELECT 'abc"))).toBe('sql_unterminated_quote');
    expect(reasonOf(() => compileNamed('SELECT "abc'))).toBe('sql_unterminated_quote');
    expect(reasonOf(() => compileNamed('SELECT 1 /* open'))).toBe('sql_unterminated_comment');
  });

  it(`refuses more than ${MAX_BINDS} distinct parameters (LL-14)`, () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `:p${i}`).join(', ');
    expect(compileNamed(`SELECT ${names(100)}`).names).toHaveLength(100);
    expect(reasonOf(() => compileNamed(`SELECT ${names(101)}`))).toBe('sql_too_many_params');
  });

  it('refuses missing, undefined, non-finite and unused values', () => {
    const c = compileNamed('SELECT :a, :b');
    expect(reasonOf(() => bindValues(c, { a: 1 }))).toBe('sql_param_missing:b');
    expect(reasonOf(() => bindValues(c, { a: 1, b: undefined as unknown as null }))).toBe('sql_param_missing:b');
    expect(reasonOf(() => bindValues(c, { a: 1, b: Number.NaN }))).toBe('sql_param_not_finite:b');
    expect(reasonOf(() => bindValues(c, { a: 1, b: 2, c: 3 }))).toBe('sql_param_unused:c');
    expect(bindValues(c, { a: null, b: true })).toEqual([null, true]);
  });
});
