// @vitest-environment node
// "Run reminders now" is not in production (API-411 answers 404 there). The button, its words and the card that holds it are drawn only inside
// `import.meta.env.MODE !== 'production'`, which Vite folds at build time, so production's build has no such button and none of its sentences
// (the words are in a file of their own, runCopy.ts, imported by nothing else). The production build itself is checked by `grep` in the gates.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(here, file), 'utf8');
const GUARD = "import.meta.env.MODE !== 'production' ?";

describe('run reminders is folded out of production', () => {
  it('draws the button only behind the build-time guard, in the popover and on the page', () => {
    for (const [file, use] of [
      ['components/NotificationsPanel.tsx', '<RunReminders'],
      ['pages.tsx', '<RunReminders'],
    ] as const) {
      const source = read(file);
      const at = source.indexOf(use);
      expect(at, file).toBeGreaterThan(-1);
      const guard = source.lastIndexOf(GUARD);
      expect(guard, file).toBeGreaterThan(-1);
      expect(guard, file).toBeLessThan(at);
      expect(source.indexOf(use, at + 1), `${file} draws it once`).toBe(-1);
    }
  });

  it('keeps its words out of the shared copy, in a file only the component and the page import', () => {
    expect(read('copy.ts')).not.toMatch(/Run reminders|reminders made/);
    expect(read('runCopy.ts')).toMatch(/Run reminders now/);
    for (const file of ['components/RunReminders.tsx', 'pages.tsx']) expect(read(file), file).toContain("runCopy.ts'");
    for (const file of ['components/NotificationsPanel.tsx', 'components/NotificationsList.tsx', 'model.ts']) expect(read(file), file).not.toContain('runCopy');
  });

  it('keeps the shell-side parts free of the workspace (the shell imports them, and the workspace imports the shell)', () => {
    for (const file of ['components/NotificationsPanel.tsx', 'components/NotificationsList.tsx', 'components/NotificationRow.tsx', 'components/RunReminders.tsx', 'mutations.ts']) {
      const source = read(file);
      expect(source, file).not.toMatch(/shared\/(workspace|write)\.ts|shared\/viewAs\/index/);
    }
  });
});

describe('the shared list keeps its boxes (ui-standards 3.1a, 3.8a)', () => {
  const css = read('notifications.module.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => new RegExp(`(?:^|[\\s}])${selector.replace(/[.[\]="]/g, '\\$&')}\\s*{([^}]*)}`).exec(css)?.[1] ?? '';

  it('holds the switch and "Mark all read" on one line at every width: no wrapping, the button never shrinks or takes a row', () => {
    expect(rule('.switchRow')).toMatch(/flex-wrap:\s*nowrap;/);
    expect(rule('.switchRow')).toMatch(/justify-content:\s*space-between;/);
    expect(rule('.markAll')).toMatch(/flex:\s*none;/);
    expect(rule('.markAll')).toMatch(/white-space:\s*nowrap;/);
  });

  it('gives the popover\'s list a box of five rows whatever it holds, which an empty or failed list fills', () => {
    expect(rule('.area')).toMatch(/flex:\s*0 1 calc\(var\(--size-row-list\) \* 5\);/);
    expect(rule('.fill')).toMatch(/block-size:\s*100%;/);
  });

  it('is one component for both places: the page and the popover import the same list', () => {
    expect(read('pages.tsx')).toContain("from './components/NotificationsList.tsx'");
    expect(read('skeleton.tsx')).toContain("from './components/NotificationsList.tsx'");
    expect(read('components/NotificationsPanel.tsx')).toContain("from './NotificationsList.tsx'");
  });
});

describe('a notification\'s sentence is never cut', () => {
  const css = read('notifications.module.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => new RegExp(`(?:^|[\\s}])${selector.replace(/[.[\]="]/g, '\\$&')}\\s*{([^}]*)}`).exec(css)?.[1] ?? '';

  it('lets the sentence and the line under it wrap: no nowrap, no clipping, no fade, and the glyph, dot and chevron level with the first line', () => {
    const shared = /\.title,\s*\.meta\s*{([^}]*)}/.exec(css)?.[1] ?? '';
    expect(shared).toMatch(/overflow-wrap:\s*anywhere;/);
    for (const body of [shared, rule('.title'), rule('.meta')]) expect(body).not.toMatch(/white-space:\s*nowrap|overflow:\s*hidden|mask-image|text-overflow|line-clamp/);
    expect(css).not.toMatch(/mask-image/);
    expect(css).toMatch(/\.row \.rowLink,\s*\.row \.rowLink\[data-variant="standalone"\]\s*{[^}]*align-items:\s*start;/);
  });
});
