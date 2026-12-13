// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { FAMILY_GLYPH, STATE_FAMILIES, StatusChip } from './StatusChip.tsx';

afterEach(cleanup);

const chip = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="status-chip"]')!;

describe('StatusChip', () => {
  it('is a plain neutral label with no shape when it has no family, and always carries its word', () => {
    render(h(StatusChip, { children: 'Carried over' }));
    expect(chip().dataset['family']).toBe('plain');
    expect(chip().textContent).toBe('Carried over');
    expect(chip().querySelector('svg')).toBeNull();
  });

  it.each(STATE_FAMILIES)('marks the %s family for the stylesheet and draws that family\'s own shape, decorative, before the word', (family) => {
    render(h(StatusChip, { family, children: 'Status' }));
    expect(chip().dataset['family']).toBe(family);
    const icon = chip().firstElementChild;
    expect(icon?.getAttribute('data-icon')).toBe(FAMILY_GLYPH[family]);
    expect(icon?.getAttribute('data-size')).toBe('sm');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(chip().textContent).toBe('Status');
  });

  it('gives every family its own shape', () => {
    expect(new Set(Object.values(FAMILY_GLYPH)).size).toBe(STATE_FAMILIES.length);
    expect(FAMILY_GLYPH).toMatchObject({ idle: 'circle-dashed', progress: 'half-circle', waiting: 'hourglass', good: 'check', attention: 'triangle', problem: 'cross-circle' });
  });

  it('stays one line (ui-standards 1.7): long words fade at the edge and are whole in the page', async () => {
    const long = 'Half-year review, H1 2026: Exceeds expectations and ready for the next level of the role';
    render(h(StatusChip, { family: 'good', children: long }));
    expect(chip().textContent).toBe(long); // a screen reader hears all of it
    const source = await moduleCss(new URL('./StatusChip.module.css', import.meta.url));
    const text = /\.text\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(text).toMatch(/white-space:\s*nowrap;/);
    expect(text).toMatch(/overflow:\s*hidden;/);
    expect(text).toMatch(/mask-image:/);
    expect(source).not.toMatch(/overflow-wrap:\s*anywhere|white-space:\s*normal/);
  });
});
