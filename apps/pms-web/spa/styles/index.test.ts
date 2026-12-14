import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import mainSource from '../main.tsx?raw';

const LAYER_ORDER = '@layer reset, tokens, base, components;';

/** The top-level statements of a stylesheet, comments removed: `@x ...;` lines and `selector-or-at-rule { ... }` blocks. */
function topLevel(css: string): Array<{ head: string; body: string | null }> {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Array<{ head: string; body: string | null }> = [];
  let depth = 0;
  let start = 0;
  let head = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{') {
      if (depth === 0) head = text.slice(start, i).trim();
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) {
        out.push({ head, body: text.slice(text.indexOf('{', start) + 1, i) });
        start = i + 1;
      }
    } else if (c === ';' && depth === 0) {
      out.push({ head: text.slice(start, i + 1).trim(), body: null });
      start = i + 1;
    }
  }
  return out;
}

/** Node's file API, untyped: Vitest serves `.css` imports as empty modules, even with `?raw`, and the SPA has no Node types. */
interface Files {
  readFile(path: URL, encoding: 'utf8'): Promise<string>;
  readdir(path: URL, options: { recursive: true }): Promise<string[]>;
}
const files = (): Promise<Files> => import(/* @vite-ignore */ 'node:fs/promises' as string) as Promise<Files>;

/** Every stylesheet in the SPA and the UI kit, by path from the repository root, as text. */
async function stylesheets(): Promise<Map<string, string>> {
  const fs = await files();
  const sheets = new Map<string, string>();
  for (const dir of ['apps/pms-web/spa/', 'packages/ui/src/']) {
    const root = new URL(`../../../../${dir}`, import.meta.url);
    for (const file of await fs.readdir(root, { recursive: true })) {
      if (file.endsWith('.css')) sheets.set(dir + file, await fs.readFile(new URL(file, root), 'utf8'));
    }
  }
  return sheets;
}

describe('the SPA stylesheet (11 §13.1)', () => {
  let sheets = new Map<string, string>();
  let statements: ReturnType<typeof topLevel> = [];
  beforeAll(async () => {
    sheets = await stylesheets();
    statements = topLevel(sheets.get('apps/pms-web/spa/styles/index.css') ?? '');
  });

  it('declares the cascade layers first, once for the whole app', () => {
    expect(statements[0]).toEqual({ head: LAYER_ORDER, body: null });
    expect(sheets.size).toBeGreaterThan(5);
    const declaring = [...sheets].filter(([, css]) => /@layer\s+[\w-]+\s*,/.test(css)).map(([file]) => file);
    expect(declaring).toEqual(['apps/pms-web/spa/styles/index.css']);
  });

  it('imports the generated token and font files unchanged into the tokens layer', () => {
    expect(statements.slice(1, 3).map((s) => s.head)).toEqual([
      '@import url("@pms/ui/tokens.css") layer(tokens);',
      '@import url("@pms/ui/fonts.css") layer(tokens);',
    ]);
  });

  it('has no unlayered rule: every block is a layer named in the order', () => {
    const blocks = statements.filter((s) => s.body !== null).map((s) => s.head);
    expect(blocks).toEqual(['@layer reset', '@layer base']);
  });

  it('gives headings and paragraphs no margin, so none can collapse through <main> (11 §11.1)', () => {
    const reset = statements.find((s) => s.head === '@layer reset')?.body ?? '';
    const rule = /([^{}]+)\{\s*margin:\s*0;\s*\}/.exec(reset);
    const selectors = rule?.[1]?.split(',').map((s) => s.trim()) ?? [];
    expect(selectors).toEqual(expect.arrayContaining(['body', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p']));
  });

  it('keeps the document as the scroller with no native bar and no gutter (the kit draws the thumb), and draws the focus ring from tokens', () => {
    const base = statements.find((s) => s.head === '@layer base')?.body ?? '';
    expect(base).not.toMatch(/scrollbar-gutter/);
    expect(base).toMatch(/html\s*\{[^}]*scrollbar-width:\s*none;/);
    expect(base).toMatch(/html::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/);
    expect(base).not.toMatch(/html\s*\{[^}]*overflow/); // the document itself scrolls: no inner scroller replaces it
    expect(base).toMatch(/:focus-visible\s*\{[^}]*outline:\s*var\(--size-focus-ring\) solid var\(--color-focus-ring\);/);
  });

  it('is imported by main.tsx before anything else, so its layer order comes first in the bundle', () => {
    const firstImport = /^import\s+([^;]+);/m.exec(mainSource)?.[1];
    expect(firstImport).toBe("'./styles/index.css'");
  });
});

describe('the pressable rule React Aria would inject', () => {
  it('is served in the stylesheet, and the page carries the id that stops the injection (blocked by style-src self)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const read = (path: string): string => readFileSync(resolve(here, path), 'utf8');
    const id = /STYLE_ID = '([^']+)'/.exec(read('../../../../node_modules/react-aria/dist/private/interactions/usePress.mjs'))?.[1];
    expect(id).toBe('react-aria-pressable-style');
    expect(read('../index.html')).toContain(`id="${id}"`);
    expect(read('./index.css')).toMatch(/\[data-react-aria-pressable\]\s*\{\s*touch-action: pan-x pan-y pinch-zoom;/);
  });
});
