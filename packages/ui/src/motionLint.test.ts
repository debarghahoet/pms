// @vitest-environment node
// ui-standards, Motion: only transform and opacity animate, and every duration, delay and easing is a --motion-* token.
// This reads every style of the kit and of the SPA (and motion.css, which holds the keyframes) and checks each `transition`,
// `animation` and `will-change` in them. A control's one-step hover fill is instant, so a transition that names a colour, a
// shadow, a size or a position fails here whatever its selector.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KIT = dirname(fileURLToPath(import.meta.url));
const ROOTS = [KIT, join(KIT, '../../../apps/pms-web/spa')];
const SKIP = new Set(['tokens.css', 'fonts.css']);

/** What may animate: transform and its individual properties, and opacity. */
const MOVES = new Set(['transform', 'translate', 'scale', 'rotate', 'opacity']);
const TOKEN_TIME = /^(?:var\(--motion-(?:fast|base|slow|spin)\)|calc\(var\(--motion-(?:fast|base|slow)\)[^)]*\))$/;
const TOKEN_EASE = /^var\(--motion-ease(?:-exit)?\)$/;

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : cssFiles(path);
    return name.endsWith('.css') && !SKIP.has(name) ? [path] : [];
  });
}

/** Splits at the separators outside brackets: `a, b(c, d)` at a comma gives two parts. */
function split(value: string, separator: ',' | ' '): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value.trim()) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (depth === 0 && (separator === ' ' ? /\s/.test(char) : char === separator)) {
      if (current !== '') parts.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

const isTime = (word: string): boolean => /^-?[\d.]+m?s$/.test(word) || /^var\(--motion-(?:fast|base|slow|spin)\)$/.test(word) || word.startsWith('calc(var(--motion');

interface Found {
  file: string;
  property: string;
  value: string;
  rule: string;
}

function declarations(): Found[] {
  const found: Found[] = [];
  for (const root of ROOTS) {
    for (const file of cssFiles(root)) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const match of css.matchAll(/(?:^|[{;}\s])((?:transition|animation)(?:-[a-z-]+)?|will-change)\s*:\s*([^;{}]+)/g)) {
        const index = match.index ?? 0;
        const rule = css.slice(Math.max(css.lastIndexOf('}', index), css.lastIndexOf('{', index)) + 1, index) + `${match[1] ?? ''}: ${match[2] ?? ''}`;
        found.push({ file: relative(join(KIT, '../../..'), file), property: match[1] ?? '', value: (match[2] ?? '').trim(), rule });
      }
    }
  }
  return found;
}

const FOUND = declarations();
const where = (f: Found): string => `${f.file}: ${f.property}: ${f.value}`;

describe('motion in styles (ui-standards, Motion)', () => {
  it('finds the styles it checks', () => {
    expect(FOUND.length).toBeGreaterThan(30);
    expect(new Set(FOUND.map((f) => f.file)).size).toBeGreaterThan(10);
  });

  it('transitions, will-change and animation shorthands name only transform and opacity', () => {
    for (const f of FOUND) {
      if (f.property === 'transition-property' || f.property === 'will-change') {
        for (const name of split(f.value, ',')) expect(MOVES.has(name) || name === 'none' || name === 'auto', where(f)).toBe(true);
      }
      if (f.property === 'transition') {
        for (const item of split(f.value, ',')) {
          const name = split(item, ' ')[0] ?? '';
          expect(MOVES.has(name) || name === 'none', where(f)).toBe(true);
        }
      }
    }
  });

  it('every keyframes block animates only transform and opacity', () => {
    for (const root of ROOTS) {
      for (const file of cssFiles(root)) {
        const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        for (const block of css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
          for (const property of (block[1] ?? '').matchAll(/([a-z-]+)\s*:/g)) {
            expect(MOVES.has(property[1] ?? '') || property[1] === 'animation-timing-function', `${relative(KIT, file)}: @keyframes ${property[1]}`).toBe(true);
          }
        }
      }
    }
  });

  it('keyframes live in motion.css only (the kit\'s one place for them)', () => {
    for (const root of ROOTS) {
      for (const file of cssFiles(root)) {
        const has = /@keyframes/.test(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
        expect(has, relative(KIT, file)).toBe(file === join(KIT, 'motion.css'));
      }
    }
  });

  it('every duration and delay is a --motion token', () => {
    let seen = 0;
    for (const f of FOUND) {
      if (/^(?:transition|animation)-(?:duration|delay)$/.test(f.property)) {
        seen += 1;
        for (const time of split(f.value, ',')) expect(TOKEN_TIME.test(time), where(f)).toBe(true);
      }
      if (f.property === 'transition' || f.property === 'animation') {
        for (const item of split(f.value, ',')) {
          for (const word of split(item, ' ')) if (isTime(word)) {
            seen += 1;
            expect(TOKEN_TIME.test(word), where(f)).toBe(true);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('every easing is --motion-ease or --motion-ease-exit (the spinner alone turns evenly)', () => {
    let seen = 0;
    for (const f of FOUND) {
      if (/^(?:transition|animation)-timing-function$/.test(f.property)) {
        seen += 1;
        for (const ease of split(f.value, ',')) {
          const spinner = ease === 'linear' && /animation-iteration-count:\s*infinite/.test(f.rule + findRule(f));
          expect(TOKEN_EASE.test(ease) || spinner, where(f)).toBe(true);
        }
      }
      if (f.property === 'transition' || f.property === 'animation') {
        for (const item of split(f.value, ',')) {
          for (const word of split(item, ' ')) if (/^(?:ease|ease-in|ease-out|ease-in-out|linear|cubic-bezier|steps)/.test(word)) expect.fail(where(f));
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('nothing loops but the busy spinner, and nothing pulses on its own', () => {
    for (const f of FOUND) {
      if (f.property === 'animation-iteration-count') {
        expect(f.file, where(f)).toBe('packages/ui/src/motion.css');
        expect(f.value).toBe('infinite');
      }
      if (f.property === 'animation-name') expect(['none', 'pms-spin', 'pms-rise', 'pms-fade'].includes(f.value) || f.file.endsWith('pageTransition.module.css'), where(f)).toBe(true);
    }
  });
});

/** The rest of the rule that holds a declaration, for the spinner's `linear`, which sits beside its iteration count. */
function findRule(f: Found): string {
  const css = readFileSync(join(KIT, '../../..', f.file), 'utf8');
  const at = css.indexOf(f.value);
  const open = css.lastIndexOf('{', at);
  const close = css.indexOf('}', at);
  return css.slice(open, close);
}
