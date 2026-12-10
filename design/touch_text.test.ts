// Below 600 px the text you type in a field is 16 (iOS Safari zooms into smaller text), but a control label stays 14: 16 is only for long text people
// read (ui-standards 1.3, 1.5). So the `touch` media block in tokens.css raises --text-field and leaves --text-control alone, and every control still
// adds up to its size token on a phone: a 14 label (20 line) in a 44 box, a 16 field (24 line) in the same 44 box.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(repo, 'packages/ui/src/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const declared = (block: string): Map<string, string> => new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]));
const touchBlock = /@media \(max-width: 599\.98px\) \{\s*:root \{([^}]*)\}/.exec(css)?.[1] ?? '';
const base = declared(css.slice(0, css.indexOf('@media')));
const touch = declared(touchBlock);

/** A token as px in the phone context: the touch overrides first, then the base values, followed through var(). */
function px(name: string): number {
  const v = touch.get(name) ?? base.get(name);
  if (v === undefined) throw new Error(`no ${name}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (ref) return px(ref);
  const n = /^(-?\d+(?:\.\d+)?)px$/.exec(v)?.[1];
  if (n === undefined) throw new Error(`not a length: ${name}: ${v}`);
  return Number(n);
}

describe('the touch media block (below 600 px)', () => {
  it('sets --text-field and --text-field-lh to the body size and line height', () => {
    expect(touch.get('--text-field')).toBe('var(--text-body)');
    expect(touch.get('--text-field-lh')).toBe('var(--text-body-lh)');
    expect(px('--text-field')).toBe(16);
    expect(px('--text-field-lh')).toBe(24);
  });

  it('no longer sets --text-control or --text-control-lh: control labels stay 14 / 20 at every width', () => {
    expect(touchBlock).not.toBe('');
    expect([...touch.keys()].filter((k) => k.startsWith('--text-control'))).toEqual([]);
    expect(px('--text-control')).toBe(14);
    expect(px('--text-control-lh')).toBe(20);
  });

  it('starts --text-field at the 14 UI size, the same as --text-control, above 600 px', () => {
    expect(base.get('--text-field')).toBe('var(--text-ui)');
    expect(base.get('--text-field-lh')).toBe('var(--text-ui-lh)');
    expect(base.get('--text-field-weight')).toBe(base.get('--text-control-weight'));
    expect(base.get('--text-field-tracking')).toBe(base.get('--text-control-tracking'));
  });

  it.each(['sm', 'md', 'lg'])('keeps a %s control exactly its size token: the label line + 2 × the control padding + 2 × border', (s) => {
    expect(px(`--size-control-${s}`)).toBe(44);
    expect(px('--text-control-lh') + 2 * px(`--size-control-${s}-padding-block`) + 2 * px('--size-border')).toBe(44);
  });

  it.each(['sm', 'md', 'lg'])('keeps a %s field exactly its size token: the field line + 2 × the field padding + 2 × border', (s) => {
    expect(px(`--size-field-${s}-padding-block`)).toBe(9);
    expect(px('--text-field-lh') + 2 * px(`--size-field-${s}-padding-block`) + 2 * px('--size-border')).toBe(px(`--size-control-${s}`));
  });
});
