// @vitest-environment node
// O-35b, from the source: an area never unmounts a dialog or drawer to close it. The kit's exit fade runs on an overlay that is still mounted
// when `isOpen` turns false; `thing === null ? null : <XDialog isOpen />` cuts it. Keep it mounted and drive `isOpen` (shared/useOverlayTarget.ts).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx$/.test(name) ? [path] : [];
  });

// `x ? null : <FooDialog …`, `x ? <FooDrawer … : null` and `x && <FooDialog …`, on one line, with no `isOpen=` to drive it
const CONDITIONAL = /(\? null : <[A-Z]\w*(Dialog|Drawer)\b|\? <[A-Z]\w*(Dialog|Drawer)\b|&& <[A-Z]\w*(Dialog|Drawer)\b)/;

describe('dialogs and drawers fade out as they close (O-35b)', () => {
  it('no area mounts a dialog or drawer conditionally without driving its isOpen', () => {
    const found = files(ROOT)
      .flatMap((path) => readFileSync(path, 'utf8').split('\n').map((text, i) => ({ at: `${relative(ROOT, path)}:${i + 1}`, text })))
      .filter(({ text }) => !/^\s*(\/\/|\*)/.test(text) && CONDITIONAL.test(text) && !/isOpen=/.test(text))
      .filter(({ text }) => !/\.shown === undefined \?/.test(text)) // useOverlayTarget's: mounted from the first opening on, isOpen driven by its `open`
      .filter(({ text }) => !/\? <[A-Z]\w*(Dialog|Drawer)\b[^:]*: <[A-Z]\w*(Dialog|Drawer)\b/.test(text)) // a choice between two overlays, one of which is always there
      .map(({ at, text }) => `${at}  ${text.trim()}`);
    expect(found).toEqual([]);
  });

  it('no dialog or drawer is open for good: a bare `isOpen` prop means its parent unmounts it to close (multi-line mounts included)', () => {
    const found = files(ROOT)
      .flatMap((path) => readFileSync(path, 'utf8').split('\n').map((text, i) => ({ at: `${relative(ROOT, path)}:${i + 1}`, text })))
      .filter(({ text }) => /^\s*isOpen$/.test(text))
      .map(({ at }) => at);
    expect(found).toEqual([]);
  });
});
