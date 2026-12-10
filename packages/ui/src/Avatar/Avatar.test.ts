// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar, initialsOf } from './Avatar.tsx';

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

  it('has the same fill whatever the name: no tint prop, no tint attribute, no status hue in its styles', async () => {
    const names = ['Tech Manager A', 'Tech Engineer B', 'Marketing Lead C', 'Product Designer D', 'HR Admin E', 'Ann A', 'Bo B', 'Cy C', ''];
    const seen = new Set<string>();
    for (const name of names) {
      const { container, unmount } = render(h(Avatar, { name }));
      const node = container.querySelector<HTMLElement>('[data-component="avatar"]')!;
      expect(node.getAttributeNames().filter((attr) => attr.startsWith('data-')).sort()).toEqual(['data-component', 'data-size']);
      seen.add(node.className + '|' + node.getAttribute('style'));
      unmount();
    }
    expect(seen.size).toBe(1); // one class, no inline colour: every avatar is painted by the same rule
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const css = (await fs.readFile(`${root}${decodeURIComponent(new URL('./Avatar.module.css', import.meta.url).pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/data-tint|--color-(info|success|warning|danger|progress|waiting|accent)/);
    expect(/\.root\s*{([^}]*)}/.exec(css)?.[1]).toMatch(/background-color:\s*var\(--color-neutral-bg\);\s*color:\s*var\(--color-text-muted\);/);
  });

  it('is decorative by default: hidden from assistive tech, md', () => {
    render(h(Avatar, { name: 'Tech Manager A' }));
    expect(avatar().textContent).toBe('TA');
    expect(avatar().getAttribute('aria-hidden')).toBe('true');
    expect(avatar().hasAttribute('role')).toBe(false);
    expect(avatar().dataset['size']).toBe('md');
  });

  it('is an image with a name when given a label', () => {
    render(h(Avatar, { name: 'Tech Manager A', label: 'Tech Manager A', size: 'lg' }));
    expect(screen.getByRole('img', { name: 'Tech Manager A' })).toBe(avatar());
    expect(avatar().hasAttribute('aria-hidden')).toBe(false);
    expect(avatar().dataset['size']).toBe('lg');
  });
});
