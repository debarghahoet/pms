// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ICON_NAMES, Icon } from './Icon.tsx';

afterEach(cleanup);

describe('Icon (CMP-18)', () => {
  it('has CMP-18\'s set in 14 drawings (✓ serves Acknowledged and the tick), plus 11 §9.1\'s error for Field and spinner for Button, then the navigation\'s 19', () => {
    expect(ICON_NAMES).toEqual([
      'circle', 'circle-dashed', 'hourglass', 'cross-circle', 'half-circle', 'filled-circle', 'return-arrow', 'check-circle', 'filled-triangle', 'check',
      'dash', 'cross', 'circle-slash', 'triangle', 'eye', 'chevron', 'info', 'error', 'spinner',
      'home', 'goal', 'target', 'chart', 'calendar', 'message', 'clipboard', 'users', 'insights', 'tasks',
      'building', 'grid', 'cycle', 'settings', 'collapse', 'expand', 'help', 'menu', 'play',
      'more', 'grip', 'plus', 'arrow-up-right', 'arrow-down-left', 'download', 'filter', 'line-chart', 'user', 'clock', 'search', 'maximize', 'sidebar', 'star', 'bell',
    ]);
  });

  it.each(ICON_NAMES)('draws %s hidden from assistive tech, on the 20 px grid, in currentColor', (name) => {
    const { container } = render(createElement(Icon, { name }));
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 20 20');
    expect(svg?.getAttribute('stroke')).toBe('currentColor');
    expect(svg?.getAttribute('fill')).toBe('none');
    expect(svg?.getAttribute('data-component')).toBe('icon');
    expect(svg?.querySelectorAll('path, circle').length).toBeGreaterThan(0);
    // a filled part is filled with the text colour, never a fixed colour (11 §9.2)
    for (const el of svg?.querySelectorAll('[fill]') ?? []) expect(el.getAttribute('fill')).toBe('currentColor');
    expect(container.textContent).toBe(''); // no text: the word beside it carries the meaning
  });

  it('keeps circles and every absolute path point inside the live area, 2.5 to 17.5 (11 §9.2)', () => {
    const inside = (v: number, what: string): void => {
      expect(v, what).toBeGreaterThanOrEqual(2.5);
      expect(v, what).toBeLessThanOrEqual(17.5);
    };
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(createElement(Icon, { name }));
      for (const el of container.querySelectorAll('circle')) {
        const [cx = 0, cy = 0, r = 0] = ['cx', 'cy', 'r'].map((a) => Number(el.getAttribute(a)));
        for (const v of [cx - r, cy - r, cx + r, cy + r]) inside(v, name);
      }
      for (const el of container.querySelectorAll('path')) {
        const d = el.getAttribute('d') ?? '';
        // M and L take pairs, H an x, V a y, A ends on its 6th and 7th numbers; relative segments are not followed
        for (const [, cmd = '', args = ''] of d.matchAll(/([MLHVA])([^A-Za-z]*)/g)) {
          const n = (args.match(/-?[\d.]+/g) ?? []).map(Number);
          const points = cmd === 'A' ? n.filter((_, i) => i % 7 >= 5) : n;
          for (const v of points) inside(v, `${name}: ${d}`);
        }
      }
      unmount();
    }
  });

  it('defaults to md, offers sm, and turns only the chevron', () => {
    const { container } = render(
      createElement('div', null,
        createElement(Icon, { name: 'eye' }),
        createElement(Icon, { name: 'eye', size: 'sm' }),
        createElement(Icon, { name: 'chevron' }),
        createElement(Icon, { name: 'chevron', direction: 'left' }),
        createElement(Icon, { name: 'check', direction: 'left' }),
      ),
    );
    const svgs = [...container.querySelectorAll('svg')];
    expect(svgs.map((s) => s.getAttribute('data-size'))).toEqual(['md', 'sm', 'md', 'md', 'md']);
    expect(svgs.map((s) => s.getAttribute('data-direction'))).toEqual([null, null, 'down', 'left', null]);
  });
});
