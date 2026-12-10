// @vitest-environment node
// The only hover a kit control may have is one step of its own fill or ink (ui-standards, States): never a border, a shadow, a ring or a size
// change, and never the pressed fill. This reads every style of the kit and checks each rule whose selector reacts to the pointer.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KIT = dirname(fileURLToPath(import.meta.url));

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.module.css') ? [path] : [];
  });
}

describe('hover in the kit', () => {
  it('only ever steps a control\'s own fill or ink, never a border, shadow, ring or size, and never to the pressed fill', () => {
    let seen = 0;
    for (const file of cssFiles(KIT)) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = (rule[1] ?? '').trim();
        if (!/:hover|\[data-hovered\]/.test(selector)) continue;
        seen += 1;
        const body = rule[2] ?? '';
        const where = `${relative(KIT, file)} ${selector.replace(/\s+/g, ' ')}`;
        expect(body, where).not.toMatch(/box-shadow|outline|border-width|border-style|inline-size|block-size|transform|translate|scale|margin|padding/);
        expect(body, where).not.toMatch(/bg-pressed|accent-pressed/);
        const border = /border(?:-[a-z]+)*-color:\s*([^;]+);/.exec(body)?.[1]?.trim();
        const fill = /background-color:\s*([^;]+);/.exec(body)?.[1]?.trim();
        if (border !== undefined) expect(border, `${where}: a border may only follow the fill it sits on`).toBe(fill);
        expect(body, where).not.toMatch(/text-decoration/);
      }
    }
    expect(seen).toBeGreaterThan(10);
  });
});
