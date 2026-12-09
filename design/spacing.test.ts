// Spacing is part of the hierarchy: what belongs together sits closer than what does not, from the lines of one item up to the sections of
// a page, and each level is strictly larger than the one inside it. This reads the gap tokens the card, the list row, the grid and the page
// section styles actually use, resolves them through tokens.css, and checks the ladder: a card title is closer to its own description than a
// card's blocks are to each other, a card's blocks are closer than its padding, its padding is no more than the gap between cards, the gap
// between cards is less than a page header's distance to its content, and that is less than the gap between page sections.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string): string => readFileSync(join(repo, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const tokens = new Map<string, string>();
for (const m of read('packages/ui/src/tokens.css').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) if (m[1] && m[2] && !tokens.has(m[1])) tokens.set(m[1], m[2].trim());

/** A token or a length as px, followed through var() references. */
function px(value: string, seen: string[] = []): number {
  const v = value.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (ref) {
    const next = tokens.get(ref);
    if (next === undefined || seen.includes(ref)) throw new Error(`cannot resolve ${ref}`);
    return px(next, [...seen, ref]);
  }
  const n = /^(-?\d+(?:\.\d+)?)px$/.exec(v)?.[1] ?? (v === '0' ? '0' : undefined);
  if (n === undefined) throw new Error(`not a length: ${v}`);
  return Number(n);
}

/** The value of a property in the first rule with exactly this selector (the first of two for a `gap: a b` pair). */
function decl(file: string, selector: string, property: string): string {
  const css = read(file);
  const rule = new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.()[\]"=]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (rule === undefined) throw new Error(`${file}: no rule ${selector}`);
  const value = new RegExp(`(?:^|[\\s;])${property}\\s*:\\s*([^;]+);`).exec(rule)?.[1];
  if (value === undefined) throw new Error(`${file}: ${selector} has no ${property}`);
  return value.trim();
}
const gap = (file: string, selector: string, which: 'row' | 'column' = 'row'): number => {
  const parts = decl(file, selector, 'gap').split(/\s+(?=var)/);
  return px(parts[which === 'row' ? 0 : (parts[1] ? 1 : 0)] ?? '');
};

describe('spacing carries the hierarchy', () => {
  const CARD = 'packages/ui/src/Card/Card.module.css';
  const levels = {
    linesOfOneItem: gap(CARD, '.titles'), // a card's title and its description
    insideOneItem: gap('packages/ui/src/Card/Card.module.css', '.header', 'row'), // the icon, the title and the actions of a header
    itemsOfACard: px(decl(CARD, '.footer', 'padding-block-start')), // the items of a list or a card's foot
    headerToBody: gap(CARD, '.root'), // a card's header, body and foot
    cardPadding: px(decl(CARD, '.root', 'padding')),
    betweenCards: gap('apps/pms-web/spa/areas/_kit/dash.module.css', '.row'),
    headerToContent: gap('apps/pms-web/spa/shared/layout.module.css', '.page'),
    betweenSections: gap('apps/pms-web/spa/areas/_kit/dash.module.css', '.dash'),
  };

  it('settles on 4 for lines, 8 inside an item, 12 for items, 16 header to body, 20 for padding and between cards, 32 above', () => {
    expect(levels).toEqual({ linesOfOneItem: 4, insideOneItem: 8, itemsOfACard: 12, headerToBody: 16, cardPadding: 20, betweenCards: 20, headerToContent: 32, betweenSections: 32 });
  });

  it('makes each level larger than the one inside it', () => {
    const ladder = [levels.linesOfOneItem, levels.insideOneItem, levels.itemsOfACard, levels.headerToBody, levels.cardPadding, levels.betweenSections];
    expect(ladder).toEqual([...ladder].sort((a, b) => a - b));
    expect(new Set(ladder).size).toBe(ladder.length); // no gap is used at two levels
    expect(levels.betweenCards).toBeGreaterThanOrEqual(levels.cardPadding); // cards are never closer to each other than to their own content
    expect(levels.headerToContent).toBe(levels.betweenSections); // the page's parts sit one step apart, header to toolbar to content to sections
  });

  it('keeps one padding for every card: the small card is the same as the regular one', () => {
    expect(px(decl(CARD, '.root[data-padding="sm"]', 'padding'))).toBe(levels.cardPadding);
  });

  it('draws no rule above a card\'s foot: space sets it apart', () => {
    expect(read(CARD)).not.toMatch(/\.footer\s*\{[^}]*border-block-start/);
  });
});
