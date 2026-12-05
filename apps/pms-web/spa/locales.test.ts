// @vitest-environment happy-dom
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { Button, I18nProvider, Input, SearchField } from 'react-aria-components';
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from './index.html?raw';
import { APP_LOCALE, REACT_ARIA_LOCALES } from './locales.ts';

afterEach(cleanup);

/** Where React Aria's search field imports its string tables from, as the bundler sees it. */
const IMPORTER = '/repo/node_modules/react-aria/dist/private/searchfield/intlStrings.mjs';

/** What the plugin resolves a string table's import to: an empty module, or null to keep the real one. */
function resolveTable(locales: readonly string[], table: string): unknown {
  const plugin = optimizeLocales.vite({ locales }) as unknown as {
    resolveId: { handler: (id: string, importer: string, options: object) => unknown };
  };
  return plugin.resolveId.handler(`../intl/searchfield/${table}.mjs`, IMPORTER, {});
}

describe('locales (09 §10.2)', () => {
  it('declares the page in en-IN, the locale the app hands React Aria', () => {
    expect(indexHtml).toMatch(new RegExp(`<html lang="${APP_LOCALE}">`));
  });

  it('keeps only the en-US string tables in the bundle', () => {
    expect(resolveTable(REACT_ARIA_LOCALES, 'en-US')).toBeNull();
    for (const table of ['fr-FR', 'de-DE', 'ar-AE', 'ja-JP']) {
      expect(resolveTable(REACT_ARIA_LOCALES, table)).toMatch(/optimize-locales-plugin[\\/]empty\.js$/);
    }
  });

  it('would drop en-US, the only English table, if en-IN were listed instead', () => {
    expect(resolveTable([APP_LOCALE], 'en-US')).toMatch(/empty\.js$/);
  });

  it("gives an en-IN page React Aria's English strings, through its fallback to en-US", () => {
    const { getByRole } = render(
      h(I18nProvider, { locale: APP_LOCALE, children: h(SearchField, { 'aria-label': 'Search', defaultValue: 'a' }, h(Input), h(Button)) }),
    );
    expect(getByRole('button').getAttribute('aria-label')).toBe('Clear search');
  });
});
