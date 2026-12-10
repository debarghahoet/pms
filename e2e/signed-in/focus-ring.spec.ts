// A focus ring is whole (ui-standards, States; the owner's rule, 10 Dec): a keyboard walk of each main signed-in screen
// (the layout-shift set) at 1440x900 and 360x800 finds no ring cut by a box around it. For each tab stop it takes the
// element that draws the ring (the stop or one of its nearest ancestors), adds the ring's reach (width + offset) to its
// box, and checks every ancestor that clips (overflow other than visible) on the clipped axes. A box of 2 px or less is
// visually hidden on purpose (a checkbox's native input), so it is not a ring anyone sees.
import { cases, type Persona } from './routes';
import { expect, openScreen, test } from './fixtures';

const screens = cases((screen) => screen.shift);
const personas = [...new Set(screens.map((c) => c.persona))] as Persona[];
const MAX_STOPS = 120;

interface Stop {
  readonly key: string;
  readonly clipped?: string;
}

for (const persona of personas) {
  test.describe(persona, () => {
    test.use({ persona });
    for (const { screen } of screens.filter((c) => c.persona === persona)) {
      test(`${screen.name} (${screen.path}): no focus ring is cut`, async ({ page }) => {
        await openScreen(page, screen.path);
        const notNow = page.getByRole('button', { name: 'Not now' });
        if (await notNow.count()) await notNow.first().click();
        const cut: string[] = [];
        const seen = new Set<string>();
        for (let i = 0; i < MAX_STOPS; i += 1) {
          await page.keyboard.press('Tab');
          const stop: Stop | null = await page.evaluate(() => {
            const active = document.activeElement;
            if (!(active instanceof HTMLElement) || active === document.body) return null;
            const box = active.getBoundingClientRect();
            const key = `${active.tagName}|${(active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 40)}|${Math.round(box.top + scrollY)}|${Math.round(box.left)}`;
            const shown = (s: CSSStyleDeclaration) =>
              s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0 && s.outlineColor !== 'rgba(0, 0, 0, 0)' && s.opacity !== '0';
            let ring: HTMLElement | null = null;
            for (let k = 0, e: HTMLElement | null = active; k < 4 && e !== null; k += 1, e = e.parentElement) {
              if (shown(getComputedStyle(e))) {
                ring = e;
                break;
              }
            }
            if (ring === null) return { key };
            const style = getComputedStyle(ring);
            const reach = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
            const r = ring.getBoundingClientRect();
            if (r.width <= 2 || r.height <= 2) return { key };
            const edge = { l: r.left - reach, r: r.right + reach, t: r.top - reach, b: r.bottom + reach };
            for (let p = ring.parentElement; p !== null && p !== document.documentElement; p = p.parentElement) {
              const s = getComputedStyle(p);
              const x = s.overflowX !== 'visible';
              const y = s.overflowY !== 'visible';
              if (!x && !y) continue;
              const q = p.getBoundingClientRect();
              if (q.width <= 2 || q.height <= 2) return { key };
              const sides = [
                x && edge.l < q.left + Number.parseFloat(s.borderLeftWidth) - 0.5 ? 'left' : '',
                x && edge.r > q.right - Number.parseFloat(s.borderRightWidth) + 0.5 ? 'right' : '',
                y && edge.t < q.top + Number.parseFloat(s.borderTopWidth) - 0.5 ? 'top' : '',
                y && edge.b > q.bottom - Number.parseFloat(s.borderBottomWidth) + 0.5 ? 'bottom' : '',
              ].filter(Boolean);
              if (sides.length > 0) {
                const name = (active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 40);
                const where = p.closest('[data-component]')?.getAttribute('data-component') ?? p.tagName.toLowerCase();
                return { key, clipped: `"${name}" (${ring.closest('[data-component]')?.getAttribute('data-component') ?? ring.tagName.toLowerCase()}) cut at its ${sides.join(', ')} by ${where}` };
              }
            }
            return { key };
          });
          if (stop === null) continue;
          if (seen.has(stop.key)) break; // focus came round again
          seen.add(stop.key);
          if (stop.clipped !== undefined) cut.push(stop.clipped);
        }
        expect(cut, 'focus rings cut by a box around them').toEqual([]);
      });
    }
  });
}
