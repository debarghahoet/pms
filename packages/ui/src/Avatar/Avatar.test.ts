// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AVATAR_TINTS, Avatar, initialsOf, tintOf } from './Avatar.tsx';

afterEach(cleanup);

const avatar = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="avatar"]')!;

describe('Avatar', () => {
  it('takes initials from the first and last words', () => {
    expect(initialsOf('Tech Manager A')).toBe('TA');
    expect(initialsOf('  marketing   lead ')).toBe('ML');
    expect(initialsOf('Admin')).toBe('A');
    expect(initialsOf('Tech Engineer 01')).toBe('TE'); // a number is never an initial
    expect(initialsOf('42')).toBe('4');
    expect(initialsOf('élan vital')).toBe('ÉV');
    expect(initialsOf('   ')).toBe('');
  });

  it('gives a name the same tint every time, within the stylesheet\'s range', () => {
    const names = ['Tech Manager A', 'Tech Engineer B', 'Marketing Lead C', 'Product Designer D', 'HR Admin E', ''];
    for (const name of names) {
      expect(tintOf(name)).toBe(tintOf(name));
      expect(tintOf(name)).toBe(tintOf(`  ${name.toUpperCase()} `));
      expect(Number.isInteger(tintOf(name)) && tintOf(name) >= 0 && tintOf(name) < AVATAR_TINTS).toBe(true);
    }
    expect(new Set(names.map(tintOf)).size).toBeGreaterThan(1); // not all one colour
  });

  it('is decorative by default: hidden from assistive tech, md', () => {
    render(h(Avatar, { name: 'Tech Manager A' }));
    expect(avatar().textContent).toBe('TA');
    expect(avatar().getAttribute('aria-hidden')).toBe('true');
    expect(avatar().hasAttribute('role')).toBe(false);
    expect(avatar().dataset['size']).toBe('md');
    expect(avatar().dataset['tint']).toBe(String(tintOf('Tech Manager A')));
  });

  it('is an image with a name when given a label', () => {
    render(h(Avatar, { name: 'Tech Manager A', label: 'Tech Manager A', size: 'lg' }));
    expect(screen.getByRole('img', { name: 'Tech Manager A' })).toBe(avatar());
    expect(avatar().hasAttribute('aria-hidden')).toBe(false);
    expect(avatar().dataset['size']).toBe('lg');
  });
});
