// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { InfoTip } from './InfoTip.tsx';

afterEach(cleanup);

const DEFINITION = 'The average progress of the goals you own, across the quarter.';
const tip = () => render(h(InfoTip, { label: 'About Goal progress', children: DEFINITION }));
const button = () => screen.getByRole('button', { name: 'About Goal progress' });

describe('InfoTip', () => {
  it('is an icon button named for what it is about, with the definition as its accessible description whether or not it is open', () => {
    tip();
    const description = document.getElementById(button().getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe(DEFINITION);
    expect(description?.hasAttribute('hidden')).toBe(true); // read as the description, not found twice in the page
    expect(button().querySelector('[data-icon="info"]')).not.toBeNull();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens its tooltip on keyboard focus, with the definition in it', async () => {
    tip();
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      button().focus();
    });
    expect((await screen.findByRole('tooltip')).textContent).toBe(DEFINITION);
  });

  it('opens its tooltip on a press too, which is how a touch screen reaches it, and closes it on Escape', async () => {
    tip();
    await act(async () => {
      fireEvent.click(button());
    });
    expect((await screen.findByRole('tooltip')).textContent).toBe(DEFINITION);
    await act(async () => {
      fireEvent.keyDown(button(), { key: 'Escape' });
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('closes a tooltip a press opened when something else is pressed', async () => {
    render(h('div', null, h(InfoTip, { label: 'About Goal progress', children: DEFINITION }), h('p', null, 'elsewhere')));
    await act(async () => {
      fireEvent.click(button());
    });
    expect(await screen.findByRole('tooltip')).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(screen.getByText('elsewhere'));
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
