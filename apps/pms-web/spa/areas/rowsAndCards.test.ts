// @vitest-environment node
// Round 4, the visuals lane, checked from the source (O-02, O-10): every list row is 44 or 56 high with no rule between rows, and every card
// in a dashboard row is as tall as its row (the card is `fixed` inside a `DashRow`, so it never grows). The kit's own styles are tested in
// packages/ui; these are the screens' rows and cards.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, selector: string): string => new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.[\]="()*>:]/g, '\\$&')}\\s*{([^}]*)}`).exec(css)?.[1] ?? '';

describe('list rows are 44 or 56 high, with no rule between rows (O-02c)', () => {
  it('Home getting started: a step is 56, two lines, with no border', () => {
    const css = read('home/components/checklist/checklist.module.css');
    expect(rule(css, '.step')).toMatch(/min-block-size:\s*var\(--size-row-list\);/);
    expect(rule(css, '.step')).not.toMatch(/border/);
    expect(css).not.toMatch(/border-block-start:\s*var\(--size-border\) solid/);
    expect(rule(css, '.words > *')).toMatch(/white-space:\s*nowrap;/); // one line each, so the row never grows
  });

  it('the review page\'s goals, targets, questions and grades: a figure is 56, with no gap or rule between them', () => {
    const css = read('reviews/review/context/context.module.css');
    expect(rule(css, '.figure')).toMatch(/min-block-size:\s*var\(--size-row-list\);/);
    expect(rule(css, '.list')).not.toMatch(/gap|border/);
    expect(rule(css, '.name')).toMatch(/white-space:\s*nowrap;/);
  });

  it('the team person page: a past grade is a 44 high row of the card\'s lines', () => {
    const css = read('team/components/team.module.css');
    expect(rule(css, '.line')).toMatch(/min-block-size:\s*var\(--size-row-regular\);/);
    expect(read('team/person/FactsCards.tsx')).toMatch(/<li key=\{`\$\{g\.cycleName\}:\$\{g\.grade\.key\}`\} className=\{styles\.line\}>/);
    expect(read('team/person/FactsCards.tsx')).not.toMatch(/styles\.chips/);
  });

  it('the goals alignment tree: two-line rows (56) from the kit\'s Tree, each line one line', () => {
    expect(read('goals/list/AlignmentTree.tsx')).toMatch(/<Tree [^>]*lines=\{2\}/);
    const css = read('goals/list/list.module.css');
    expect(rule(css, '.treeName,\n  .treeLine')).toMatch(/white-space:\s*nowrap;/);
  });
});

describe('cards in a dashboard row are as tall as the row and never grow (O-10, rule 3.3)', () => {
  const inRow = (path: string, card: RegExp): void => {
    const source = read(path);
    expect(source, path).toMatch(/<DashRow height="(?:kpi|panel|chart)" columns="1"/);
    expect(source, path).toMatch(card);
  };

  it('Waiting for your approval, in a panel row', () => {
    inRow('goals/list/Approvals.tsx', /<Card as="section" fixed /);
    inRow('goals/list/ApprovalsSkeleton.tsx', /<Card as="section" fixed /);
  });
  it('Review cycles and Grades, best first, in a chart row', () => {
    inRow('reviews/cycles/CyclesTab.tsx', /<Card as="section" fixed /);
    inRow('reviews/grades/GradesTab.tsx', /<Card\s+as="section"\s+fixed\b/);
  });
  it('Home: getting started is a fixed panel row that never folds, and the summary rows are kpi rows', () => {
    const steps = read('home/components/checklist/ChecklistCard.tsx');
    expect(steps).toMatch(/<DashRow height="panel" columns="1">[\s\S]*<Card\s+as="section"\s+fixed\b/);
    expect(steps).not.toMatch(/useState\(done|setOpen|G\.fold|G\.unfold/);
    const page = read('home/pages.tsx');
    expect(page).toMatch(/<DashRow height="kpi" columns="1">\s*<TeamFacts /);
    expect(page).toMatch(/<DashRow height="kpi" columns="1">\s*<SetupCard /);
  });
});

describe('a sparkline takes its card\'s status colour (O-02a)', () => {
  it('a target card\'s line is in its pace\'s tone, the same as its bar', () => {
    expect(read('targets/list/TargetCard.tsx')).toMatch(/tone=\{paceBarTone\(target\.pace\)\}/);
  });
});
