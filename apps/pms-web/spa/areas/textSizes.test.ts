// @vitest-environment node
// A card uses at most three text sizes (ui-standards 1.5): the 15 title, the 14 of rows and the 12 of meta. So the quiet text an area puts in a
// row, a table or a card is 12 (`--text-xs`), and only helper text in a form (and the few lines named below) keeps 13 (`--text-help`).
// Sizes cannot be measured without a browser, so this reads the styles: every rule of the areas that sets 13 is on the list, and each class
// that moved to 12 says so. Home is another lane's, and the sign-in landing too.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SPA = join(dirname(fileURLToPath(import.meta.url)), '..');

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

/** The size token each rule of a file sets with `font-size`, as `selector -> token`. */
function sizes(file: string): Map<string, string> {
  const css = readFileSync(join(SPA, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Map<string, string>();
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const size = /font-size:\s*var\(--(text-[\w-]+)\)/.exec(rule[2] ?? '')?.[1];
    if (size !== undefined) found.set((rule[1] ?? '').trim().replace(/\s+/g, ' '), size);
  }
  return found;
}

/** Display text: in a row, a table, a card, a chart or a tile. 12. */
const DISPLAY: Record<string, string[]> = {
  'areas/goals/components/parts.module.css': ['.muted'],
  'areas/one-on-ones/components/components.module.css': ['.muted'],
  'areas/targets/components/components.module.css': ['.muted'],
  'areas/reviews/components/layout.module.css': ['.muted'],
  'areas/insights/components/muted.module.css': ['.muted'],
  'areas/people/components/text.module.css': ['.muted'],
  'areas/feedback/common/text.module.css': ['.muted'],
  'areas/feedback/common/AnswerList.module.css': ['.question'],
  'areas/feedback/results/results.module.css': ['.questionText', '.relation'],
  'areas/checkins/checkins.module.css': ['.muted', '.questionTitle'],
  'shared/layout.module.css': ['.sectionNote'],
  'routing/personMenu.module.css': ['.role'],
};

/** Helper text in a form: 13, as the kit's Field description is. Where a class served both, it was split: `.muted` for display, this for forms. */
const FORM_HELP: Record<string, string[]> = {
  'areas/goals/components/parts.module.css': ['.note'],
  'areas/targets/components/components.module.css': ['.note'],
  'areas/reviews/components/layout.module.css': ['.hint'],
  'areas/people/components/text.module.css': ['.note'],
  'areas/feedback/common/text.module.css': ['.help'],
  'areas/checkins/checkins.module.css': ['.help'],
};

describe('Text sizes in the areas', () => {
  it('sets the quiet text of rows, tables and cards at 12', () => {
    for (const [file, selectors] of Object.entries(DISPLAY)) {
      const found = sizes(file);
      for (const selector of selectors) expect(found.get(selector), `${file} ${selector}`).toBe('text-xs');
    }
  });

  it('keeps helper text in forms at 13', () => {
    for (const [file, selectors] of Object.entries(FORM_HELP)) {
      const found = sizes(file);
      for (const selector of selectors) expect(found.get(selector), `${file} ${selector}`).toBe('text-help');
    }
  });

  it('sets 13 nowhere else: a rule that does is a form helper listed here, a step or outline line of a long page, or another lane\'s', () => {
    const allowed = new Set<string>([
      ...Object.entries(FORM_HELP).flatMap(([file, selectors]) => selectors.map((selector) => `${file} ${selector}`)),
      'areas/checkins/components/parts.module.css .visibleTo', // the line under a check-in form's footer: a form's helper text
      'areas/_kit/kit.module.css .stepMark',
      'areas/_kit/kit.module.css .stepNow, .outlineNow',
      'areas/_kit/kit.module.css .outlineStatus',
    ]);
    const thirteen = cssFiles(SPA).flatMap((path) => {
      const file = relative(SPA, path);
      if (file.startsWith('areas/home/') || file.startsWith('areas/sign-in/')) return [];
      return [...sizes(file)].filter(([, size]) => size === 'text-help').map(([selector]) => `${file} ${selector}`);
    });
    expect(thirteen.filter((rule) => !allowed.has(rule))).toEqual([]);
  });
});
