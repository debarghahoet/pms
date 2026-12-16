// @vitest-environment node
// The footers of the drawers that open on a read and then offer actions (a goal, a target, a cycle, a person): the control that is on
// screen first (Close, or the link to the person's page) leads at the start edge, so the actions that arrive with the read move nothing
// (ui-standards, Motion: a page's layout is final on its first paint). The kit's footer rule is tested with the Drawer.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const AREAS = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEADS: Record<string, RegExp> = {
  'goals/detail/DrawerFooter.tsx': /<Button slot="close" data-footer-lead>\{GOALS\.close\}/,
  'targets/detail/Footers.tsx': /<Button slot="close" data-footer-lead>\s*\{TARGETS\.details\.close\}/,
  'targets/detail/TargetPanel.tsx': /<Button slot="close" data-footer-lead>\s*\{TARGETS\.details\.close\}/,
  'reviews/cycles/CycleDrawer.tsx': /<Button slot="close" data-footer-lead>\{D\.close\}/,
  'people/person/DrawerFooter.tsx': /variant="standalone" data-footer-lead/,
  'insights/drawers/DrawerShell.tsx': /<Button slot="close" data-footer-lead>/,
  'reviews/calibration/CellDrawer.tsx': /<Button slot="close" data-footer-lead>\{G\.close\}/,
};

describe('Drawers that open on a read: the leading control is anchored', () => {
  for (const [file, lead] of Object.entries(LEADS)) {
    it(file, () => {
      expect(readFileSync(join(AREAS, file), 'utf8')).toMatch(lead);
    });
  }
});
