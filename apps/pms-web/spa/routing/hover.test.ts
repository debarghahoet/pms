// @vitest-environment node
// The same rule for the app's own styles in routing/, shared/ and the forms-and-shell areas: one step of fill or ink, never the pressed fill.
// This reads their styles and checks each rule whose selector reacts to the pointer.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SPA = join(dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['routing', 'shared', 'areas/_kit', 'areas/feedback', 'areas/checkins'].map((folder) => join(SPA, folder));

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.module.css') ? [path] : [];
  });
}

describe('hover in the shell, the shared parts and the forms areas', () => {
  it('only ever steps a control\'s own fill or ink, never a border, shadow, ring or size, and never to the pressed fill', () => {
    let seen = 0;
    for (const file of FOLDERS.flatMap(cssFiles)) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = (rule[1] ?? '').trim();
        if (!/:hover|\[data-hovered\]/.test(selector)) continue;
        seen += 1;
        const body = rule[2] ?? '';
        const where = `${relative(SPA, file)} ${selector.replace(/\s+/g, ' ')}`;
        expect(body, where).not.toMatch(/box-shadow|outline|border-width|border-style|inline-size|block-size|transform|translate|scale|margin|padding/);
        expect(body, where).not.toMatch(/bg-pressed|accent-pressed/);
        const border = /border(?:-[a-z]+)*-color:\s*([^;]+);/.exec(body)?.[1]?.trim();
        const fill = /background-color:\s*([^;]+);/.exec(body)?.[1]?.trim();
        if (border !== undefined) expect(border, `${where}: a border may only follow the fill it sits on`).toBe(fill);
        expect(body, where).not.toMatch(/text-decoration/);
      }
    }
    expect(seen).toBeGreaterThan(2);
  });
});
