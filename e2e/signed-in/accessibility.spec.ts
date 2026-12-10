// Accessibility on every signed-in screen: axe with WCAG 2.2 A and AA (09 §10.2), for each persona that can see the
// screen, at 1440x900 and 360x800 (the projects set the size). Any violation fails; nothing is excluded or disabled.
// The signed-out sign-in page is in ../accessibility.spec.ts.
import AxeBuilder from '@axe-core/playwright';
import { cases, type Persona } from './routes';
import { expect, openScreen, test } from './fixtures';

const wcag22aa = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const personas = [...new Set(cases().map((c) => c.persona))] as Persona[];

for (const persona of personas) {
  test.describe(persona, () => {
    test.use({ persona });
    for (const { screen } of cases().filter((c) => c.persona === persona)) {
      test(`${screen.name} (${screen.path}) has no axe violations`, async ({ page }, testInfo) => {
        await openScreen(page, screen.path);
        const results = await new AxeBuilder({ page }).withTags(wcag22aa).analyze();
        const summary = results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 160) })) }));
        await testInfo.attach('axe-violations.json', { body: JSON.stringify(summary, null, 2), contentType: 'application/json' });
        expect(summary).toEqual([]);
        expect(results.passes.length).toBeGreaterThan(0); // axe really ran
      });
    }
  });
}
