// Layout shift on the main signed-in screens, under the slow profile (late fonts, late API answers, throttled
// network) at 1440x900 and 360x800 (the projects set the profile and the size). The gate itself is the auto
// `layoutShiftGate` fixture of ../fixtures.ts: any layout-shift entry without recent input fails the test, so
// the body only has to open the screen and wait until it has settled.
import { cases, type Persona } from './routes';
import { openScreen, test } from './fixtures';

const shifting = cases((screen) => screen.shift);
const personas = [...new Set(shifting.map((c) => c.persona))] as Persona[];

for (const persona of personas) {
  test.describe(persona, () => {
    test.use({ persona });
    for (const { screen } of shifting.filter((c) => c.persona === persona)) {
      test(`${screen.name} (${screen.path}) has no layout shift`, async ({ page }) => {
        await openScreen(page, screen.path);
      });
    }
  });
}
