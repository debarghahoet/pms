// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlainText, parsePlainText } from './PlainText.tsx';

afterEach(cleanup);

const root = (): HTMLElement | null => document.querySelector('[data-component="plain-text"]');
/** Each block as its tag and its lines, so the structure reads in one line. */
const shape = (): string[][] =>
  [...(root()?.children ?? [])].map((el) =>
    el.tagName === 'UL'
      ? ['ul', ...[...el.children].map((li) => li.textContent ?? '')]
      : ['p', ...(el.innerHTML.split('<br>').map((part) => part.replace(/<[^>]+>/g, '')))]);

describe('PlainText (CMP-52)', () => {
  it('parts paragraphs at blank lines, keeps single line breaks, and makes "- " and "• " lines one list', () => {
    render(h(PlainText, {
      text: 'Shipped the billing retry fix.\nQA earlier next time.\n\n- Pair with QA before release\n• Write the on-call runbook\nThanks for the review.\r\n\r\n\n  Last line  ',
    }));
    expect(shape()).toEqual([
      ['p', 'Shipped the billing retry fix.', 'QA earlier next time.'],
      ['ul', 'Pair with QA before release', 'Write the on-call runbook'],
      ['p', 'Thanks for the review.'],
      ['p', 'Last line'],
    ]);
    expect(root()?.dataset['variant']).toBe('record');
  });

  it('keeps markup as text: it is never read as HTML', () => {
    render(h(PlainText, { text: '<b>bold</b> <img src=x onerror="alert(1)"> &amp;' }));
    expect(root()?.querySelector('b, img')).toBeNull();
    expect(root()?.textContent).toBe('<b>bold</b> <img src=x onerror="alert(1)"> &amp;');
  });

  it('links https:// URLs in the same tab with no referrer, leaving trailing punctuation and unopened brackets out', () => {
    render(h(PlainText, {
      text: 'See https://example.org/guide. Also (https://example.org/a_(b)) and http://example.org, javascript:alert(1), https://',
    }));
    const links = screen.getAllByRole('link');
    expect(links.map((a) => [a.getAttribute('href'), a.textContent, a.getAttribute('target'), a.getAttribute('referrerpolicy')])).toEqual([
      ['https://example.org/guide', 'https://example.org/guide', null, 'no-referrer'],
      ['https://example.org/a_(b)', 'https://example.org/a_(b)', null, 'no-referrer'],
    ]);
    expect(root()?.textContent).toBe('See https://example.org/guide. Also (https://example.org/a_(b)) and http://example.org, javascript:alert(1), https://');
  });

  it('links inside list items too', () => {
    render(h(PlainText, { text: '- Runbook: https://example.org/runbook' }));
    expect(screen.getByRole('listitem').querySelector('a')?.getAttribute('href')).toBe('https://example.org/runbook');
  });

  it('says "Not answered" for an empty or blank answer, or the caller\'s words', () => {
    const { rerender } = render(h(PlainText, { text: '  \n \n' }));
    expect(root()?.textContent).toBe('Not answered');
    rerender(h(PlainText, { text: '', empty: 'No concern raised' }));
    expect(root()?.textContent).toBe('No concern raised');
  });

  it('offers compact for tables and evidence', () => {
    render(h(PlainText, { text: 'Shipped it.', variant: 'compact' }));
    expect(root()?.dataset['variant']).toBe('compact');
  });

  it('parses without rendering, for callers that count lines or items', () => {
    expect(parsePlainText('a\n- b\n- c\n\nd')).toEqual([
      { kind: 'paragraph', lines: ['a'] },
      { kind: 'list', items: ['b', 'c'] },
      { kind: 'paragraph', lines: ['d'] },
    ]);
    expect(parsePlainText('-no space\n–dash')).toEqual([{ kind: 'paragraph', lines: ['-no space', '–dash'] }]);
  });
});
