import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decimalUnits } from './common.ts';
import { CONFIG_RULES, formatPath, fromZod } from './issues.ts';

describe('issues', () => {
  it('formats paths the way YAML authors read them', () => {
    expect(formatPath(['components', 0, 'window', 'due'])).toBe('components[0].window.due');
    expect(formatPath([])).toBe('(root)');
  });

  it("maps zod's issues onto 08's layer-1 codes", () => {
    const schema = z.strictObject({ key: z.string().regex(/^[a-z]+$/), n: z.int().max(3), mode: z.enum(['a', 'b']), required: z.boolean() });
    const input = { key: 'A1', n: 4, mode: 'c', extra: 1 };
    const result = schema.safeParse(input);
    expect(result.success).toBe(false);
    const issues = result.success ? [] : fromZod(result.error, input);
    expect(issues.map((i) => [i.code, i.path.join('.')])).toEqual(
      expect.arrayContaining([
        ['CFG_FORMAT', 'key'],
        ['CFG_RANGE', 'n'],
        ['CFG_VALUE', 'mode'],
        ['CFG_TYPE', 'required'],
        ['CFG_UNKNOWN_KEY', 'extra'],
      ]),
    );
    expect(issues.find((i) => i.code === 'CFG_TYPE')?.message).toMatch(/^required/);
    expect(issues.every((i) => i.layer === 1)).toBe(true);
  });

  it('reports a missing key as required, even when its schema is an enum', () => {
    const result = z.strictObject({ mode: z.enum(['a', 'b']).nullable() }).safeParse({});
    const issues = result.success ? [] : fromZod(result.error, {});
    expect(issues).toEqual([expect.objectContaining({ code: 'CFG_TYPE', path: ['mode'] })]);
  });

  it('gives every code a layer and a source', () => {
    for (const rule of Object.values(CONFIG_RULES)) {
      expect([1, 2, 3]).toContain(rule.layer);
      expect(rule.source.length).toBeGreaterThan(0);
    }
  });

  it('compares decimals exactly (D74)', () => {
    expect(decimalUnits('1.2')).toBe(12_000);
    expect(decimalUnits('0.8')).toBeLessThan(decimalUnits('1.0'));
    expect(decimalUnits('1000000000')).toBe(10_000_000_000_000);
  });
});
