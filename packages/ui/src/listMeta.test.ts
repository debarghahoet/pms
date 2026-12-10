// The list row's look (ui-standards 4): a 12 muted meta line. The kit parts that draw one set it from the 12 token, never the 13 help size.
import { describe, expect, it } from 'vitest';
import { declarations, moduleCss } from './testing/moduleCss.ts';

const metaLines = [
  { part: 'Timeline entry', url: new URL('./Timeline/Timeline.module.css', import.meta.url), selector: '.meta' },
  { part: 'DiffList entry', url: new URL('./DiffList/DiffList.module.css', import.meta.url), selector: '.meta' },
  { part: 'ComboBox option', url: new URL('./ComboBox/ComboBox.module.css', import.meta.url), selector: '.detail' },
];

describe('list row meta lines', () => {
  it.each(metaLines)('$part: 12 muted, from --text-xs', async ({ url, selector }) => {
    const rule = declarations(await moduleCss(url), selector).join('\n');
    expect(rule).toMatch(/font-size:\s*var\(--text-xs\);/);
    expect(rule).toMatch(/line-height:\s*var\(--text-xs-lh\);/);
    expect(rule).toMatch(/color:\s*var\(--color-text-muted\);/);
    expect(rule).not.toMatch(/--text-help|--text-sm/);
  });
});
