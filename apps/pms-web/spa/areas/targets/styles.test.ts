// @vitest-environment node
// A target card has at most three text sizes (ui-standards 1.5): the 15 title and 12 chip are the kit's, so the card's own words take the
// 20 of the figure and the 12 of everything else. Read from the styles, since the sizes are not measurable without a browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));

/** The font size tokens a selector's rule declares. */
function sizesOf(file: string, selector: string): string[] {
  const css = readFileSync(join(ROOT, file), 'utf8');
  const rule = new RegExp(`${selector.replace(/[.]/g, '\\.')}[^{]*\\{([^}]*)\\}`, 'g');
  return [...css.matchAll(rule)].flatMap((match) => [...(match[1] ?? '').matchAll(/font-size:\s*var\(--(text-[\w-]+)\)/g)].map((size) => size[1] as string));
}

describe('Target card text sizes', () => {
  it('uses the 20 for the figure and the 12 meta size for its unit, achievement, last entry and period: three sizes with the 15 title and the 12 chip', () => {
    expect(sizesOf('components/components.module.css', '.actual')).toEqual(['text-xl']);
    expect(sizesOf('components/components.module.css', '.percent')).toEqual(['text-xs']);
    expect(sizesOf('components/components.module.css', '.of')).toEqual(['text-xs']);
    expect(sizesOf('list/list.module.css', '.last')).toEqual(['text-xs']);
    expect(sizesOf('list/list.module.css', '.period')).toEqual(['text-xs']);
  });
});
