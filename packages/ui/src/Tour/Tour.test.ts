// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactElement, createElement as h, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { moduleCss } from '../testing/moduleCss.ts';
import { SPOT_PAD, SPOT_RADIUS, dimPath, placeTourCard } from './geometry.ts';
import { Tour } from './Tour.tsx';
import type { TourOutcome, TourStep } from './tourTypes.ts';

const STEPS: readonly TourStep[] = [
  { id: 'a', target: '[data-tour="a"]', title: 'Your home', body: 'Everything that needs you is here.' },
  { id: 'b', target: ['[data-tour="b-wide"]', '[data-tour="b-narrow"]'], title: 'Goals', body: 'Add a goal and keep it up to date.' },
  { id: 'c', target: '[data-tour="c"]', title: 'Feedback', body: 'Ask for it, and give it.' },
];

// happy-dom lays nothing out: an element is where its data-box says ("left,top,width,height"), and has no place without one
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [left = 0, top = 0, width = 0, height = 0] = (this.getAttribute('data-box') ?? '').split(',').map(Number);
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  unmountAnnouncer();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function page(...targets: readonly string[]): HTMLElement {
  const box = document.createElement('div');
  targets.forEach((name, i) => {
    const el = document.createElement('button');
    el.dataset['tour'] = name;
    el.dataset['box'] = `${100 + i * 200},${60},${120},${36}`;
    el.textContent = `Target ${name}`;
    box.append(el);
  });
  document.body.append(box);
  return box;
}

interface Run {
  closed: TourOutcome[];
  indexes: number[];
}

function Harness({ run, steps = STEPS, waitMs, preferMs = 100 }: { run: Run; steps?: readonly TourStep[]; waitMs?: number; preferMs?: number }): ReactElement {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  return h(Tour, {
    steps,
    index,
    isOpen: open,
    ...(waitMs === undefined ? {} : { waitMs }),
    preferMs,
    onIndexChange: (next: number) => {
      run.indexes.push(next);
      setIndex(next);
    },
    onClose: (outcome: TourOutcome) => {
      run.closed.push(outcome);
      setOpen(false);
    },
  });
}

const start = (steps?: readonly TourStep[], waitMs?: number): Run => {
  const run: Run = { closed: [], indexes: [] };
  render(h(Harness, { run, ...(steps ? { steps } : {}), ...(waitMs ? { waitMs } : {}) }));
  return run;
};
/** A box variable of the open cut-out: the one the spotlight is on now. */
const slotVar = (name: string): string | undefined => document.querySelector<HTMLElement>('[data-component="tour"] [data-slot][data-open]')?.style.getPropertyValue(name);
const card = (): HTMLElement => screen.getByRole('dialog', { name: 'Guided tour' });
const press = (name: string): void => {
  act(() => fireEvent.click(within(card()).getByRole('button', { name })));
};
/** What the card says to a person: its text without the parts hidden from assistive technology (the other steps' words). */
const text = (): string => {
  const copy = card().cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent ?? '';
};
/** The step has shown: its words are on the card and the spotlight is open on its target. */
const at = (step: string, options?: { timeout: number }): Promise<void> =>
  waitFor(() => {
    expect(text()).toContain(step);
    expect(document.querySelector<HTMLElement>('[data-component="tour"]')?.dataset['state']).toBe('shown');
  }, options);

describe('Tour', () => {
  it('shows the first step beside its target, as a polite non-modal card with focus on it', async () => {
    page('a', 'b-wide', 'c');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    expect(card().getAttribute('aria-modal')).toBe('false');
    expect(text()).toContain('Step 1 of 3');
    expect(within(card()).getByRole('heading', { name: 'Your home' })).toBeTruthy();
    expect(text()).toContain('Everything that needs you is here.');
    expect(within(card()).queryByRole('button', { name: 'Back' })).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Skip tour' })).toBeTruthy();
    expect(within(card()).getByRole('button', { name: 'Next' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(card()));
  });

  it('puts the spotlight on the target and the card where there is room, and leaves the page usable', async () => {
    page('a');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    const root = document.querySelector<HTMLElement>('[data-component="tour"]');
    expect(root?.dataset['state']).toBe('shown');
    expect(slotVar('--tour-x')).toBe('100px');
    expect(slotVar('--tour-y')).toBe('60px');
    expect(slotVar('--tour-width')).toBe('120px');
    expect(slotVar('--tour-height')).toBe('36px');
    expect(root?.style.getPropertyValue('--tour-card-x')).toBe('100px');
    expect(root?.style.getPropertyValue('--tour-card-y')).toBe('108px'); // below: 60 + 36 + 12
    expect(card().dataset['placement']).toBe('bottom');
    // nothing is made inert, and the tour sits outside the app's tree
    expect(document.body.getAttribute('aria-hidden')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(root?.parentElement).toBe(document.body);
  });

  it('steps with Next and Back, shows Back from the second step and Done on the last, and finishes', async () => {
    page('a', 'b-wide', 'c');
    const run = start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    expect(text()).toContain('Goals');
    expect(within(card()).getByRole('button', { name: 'Back' })).toBeTruthy();
    press('Next');
    await at('Step 3 of 3');
    expect(within(card()).queryByRole('button', { name: 'Next' })).toBeNull();
    press('Back');
    await at('Step 2 of 3');
    press('Next');
    await at('Step 3 of 3');
    press('Done');
    expect(run.closed).toEqual(['finished']);
    expect(run.indexes).toEqual([1, 2, 1, 2]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull());
  });

  it('points at the first of several selectors that is on screen (the wide navigation, else the narrow one)', async () => {
    page('a', 'b-narrow', 'c'); // no b-wide: a narrow screen
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    await waitFor(() => expect(slotVar('--tour-x')).toBe('300px'));
  });

  it('looks only for the first selector at first, so a page still arriving is not pointed at its fallback', async () => {
    page('a', 'b-narrow', 'c'); // the fallback is there from the start; the preferred one arrives after 250 ms
    const run: Run = { closed: [], indexes: [] };
    render(h(Harness, { run, preferMs: 600 }));
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    setTimeout(() => page('b-wide'), 250); // b-wide is placed at x = 100
    await at('Step 2 of 3', { timeout: 1500 });
    await waitFor(() => expect(slotVar('--tour-x')).toBe('100px'));
  });

  it('treats an element with no box (display: none) as absent', async () => {
    const box = page('a', 'b-wide', 'b-narrow', 'c');
    box.querySelector<HTMLElement>('[data-tour="b-wide"]')?.removeAttribute('data-box');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    await waitFor(() => expect(slotVar('--tour-x')).toBe('500px')); // b-narrow, the third element
  });

  it('skips a step whose target never appears, quietly and in the direction of travel', async () => {
    page('a', 'c'); // no b
    const run = start(STEPS, 300);
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    expect(text()).toContain('Step 1 of 3'); // the old card stays while the next is waited for
    await at('Step 3 of 3', { timeout: 1500 });
    expect(run.indexes).toEqual([1, 2]);
    expect(run.closed).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
    // Back from the last step crosses the missing one the other way
    press('Back');
    await at('Step 1 of 3', { timeout: 1500 });
    expect(run.indexes).toEqual([1, 2, 1, 0]);
  });

  it('waits for a target that arrives late', async () => {
    page('a');
    start(STEPS, 1000);
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    setTimeout(() => page('b-wide'), 300);
    await at('Step 2 of 3', { timeout: 1500 });
  });

  it('ends as dismissed when no step can be shown, and says nothing', async () => {
    const run = start(STEPS, 200);
    await waitFor(() => expect(run.closed).toEqual(['dismissed']), { timeout: 2000 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ends as finished when the last steps are missing but some were shown', async () => {
    page('a');
    const run = start(STEPS, 200);
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await waitFor(() => expect(run.closed).toEqual(['finished']), { timeout: 2000 });
  });

  it('closes on Escape from anywhere on the page, as dismissed, unless something else took the key', async () => {
    const box = page('a');
    const run = start();
    await waitFor(() => expect(card()).toBeTruthy());
    const taken = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    taken.preventDefault();
    act(() => void box.firstElementChild?.dispatchEvent(taken));
    expect(run.closed).toEqual([]);
    (box.firstElementChild as HTMLElement).focus();
    act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    expect(run.closed).toEqual(['dismissed']);
  });

  it('closes on "Skip tour", as dismissed, at any step', async () => {
    page('a', 'b-wide');
    const run = start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    press('Skip tour');
    expect(run.closed).toEqual(['dismissed']);
  });

  it('gives focus back to where it was when the tour ends, and not to something that has gone', async () => {
    const box = page('a');
    const opener = document.createElement('button');
    opener.textContent = 'Take the tour';
    document.body.prepend(opener);
    opener.focus();
    start();
    await waitFor(() => expect(document.activeElement).toBe(card()));
    press('Skip tour');
    await waitFor(() => expect(document.activeElement).toBe(opener));

    cleanup();
    opener.focus();
    start();
    await waitFor(() => expect(document.activeElement).toBe(card()));
    opener.remove();
    press('Skip tour');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull());
    expect(box.isConnected).toBe(true);
    expect(document.activeElement === opener).toBe(false);
  });

  it('says each step through the polite live region', async () => {
    page('a', 'b-wide');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    const region = (): string => document.querySelector('[data-politeness="polite"]')?.textContent ?? '';
    await waitFor(() => expect(region()).toContain('Step 1 of 3. Your home. Everything that needs you is here.'));
    press('Next');
    await waitFor(() => expect(region()).toContain('Step 2 of 3. Goals. Add a goal and keep it up to date.'));
  });

  it('says a step once however often its owner draws it again with a new array of steps', async () => {
    page('a', 'b-wide');
    const run: Run = { closed: [], indexes: [] };
    const { rerender } = render(h(Harness, { run, steps: STEPS.map((s) => ({ ...s })) }));
    await waitFor(() => expect(card()).toBeTruthy());
    for (let i = 0; i < 3; i += 1) rerender(h(Harness, { run, steps: STEPS.map((s) => ({ ...s })) }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    const said = [...document.querySelectorAll('[data-politeness="polite"] > div')].filter((n) => n.textContent?.startsWith('Step 1 of 3'));
    expect(said).toHaveLength(1);
  });

  it('keeps focus on the pressed button between steps, and moves it to the card for a step that follows a wait', async () => {
    page('a', 'b-wide');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    const next = within(card()).getByRole('button', { name: 'Next' });
    act(() => next.focus());
    press('Next');
    await at('Step 2 of 3');
    expect(card().contains(document.activeElement)).toBe(true);
  });

  it('scrolls a target that is off screen into view, and follows it when the page moves', async () => {
    const box = page('a');
    const target = box.firstElementChild as HTMLElement;
    target.dataset['box'] = '100,900,120,36'; // below the 800 px screen
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }));
    target.dataset['box'] = '100,300,120,36'; // as if the scroll had landed
    act(() => void window.dispatchEvent(new Event('scroll')));
    await waitFor(() => expect(slotVar('--tour-y')).toBe('300px'));
    target.dataset['box'] = '100,320,100,36';
    act(() => void window.dispatchEvent(new Event('resize')));
    await waitFor(() => expect(slotVar('--tour-width')).toBe('100px'));
  });

  it('does not scroll a target that is already in view', async () => {
    page('a');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('waits for a target that goes away while it shows, then moves on', async () => {
    const box = page('a', 'b-wide', 'c');
    const run = start(STEPS, 300);
    await waitFor(() => expect(card()).toBeTruthy());
    box.querySelector('[data-tour="a"]')?.remove();
    act(() => void window.dispatchEvent(new Event('resize')));
    await waitFor(() => expect(run.indexes).toEqual([1]), { timeout: 2000 });
    await at('Step 2 of 3');
  });

  it('renders nothing while closed, and nothing in the page\'s own tree', () => {
    page('a');
    const { container } = render(h(Tour, { steps: STEPS, isOpen: false, index: 0, onIndexChange: () => undefined, onClose: () => undefined }));
    expect(container.innerHTML).toBe('');
    expect(document.querySelector('[data-component="tour"]')).toBeNull();
  });

  it('takes its words from the owner', async () => {
    page('a');
    render(h(Tour, {
      steps: [STEPS[0] as TourStep], isOpen: true, index: 0, onIndexChange: () => undefined, onClose: () => undefined,
      labels: { done: 'All set', skip: 'Leave', step: (n, of) => `${n}/${of}`, region: 'Tutorial' },
    }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Tutorial' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'All set' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeTruthy();
    expect(screen.getByText('1/1')).toBeTruthy();
  });

  it('moves by opacity and transform only, on the motion tokens: the dim fades in, the card rises, nothing loops', async () => {
    page('a');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    expect(card().dataset['motion']).toBe('rise'); // 8 up as it fades in (--motion-base)
    expect(document.querySelector('[data-component="tour"] [data-motion="fade"]')).toBeTruthy(); // the dim, --motion-slow
    const css = await moduleCss(new URL('./Tour.module.css', import.meta.url));
    expect(css).not.toMatch(/@keyframes|animation/);
    const properties = [...css.matchAll(/transition-property:\s*([^;]+);/g)].map((m) => m[1]);
    expect(properties.every((p) => /^(none|(opacity|translate)(, (opacity|translate))?)$/.test(p ?? ''))).toBe(true);
    expect(css).toMatch(/z-index:\s*var\(--z-popover\)/);
    expect(css).toMatch(/@media \(width < 600px\)/);
  });

  it('is placed by translate from a corner that never moves, so following a target is never a layout shift', async () => {
    const css = await moduleCss(new URL('./Tour.module.css', import.meta.url));
    const rule = (name: string): string => [...css.matchAll(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1] ?? '').join(';');
    for (const part of ['slot', 'card']) {
      // top and left never take a variable: the layout box stays put and `translate` moves it
      expect(rule(part)).toMatch(/\btop:\s*(0|100%);/);
      expect(rule(part)).not.toMatch(/\b(top|left):\s*[^;]*var\(/);
      expect(rule(part)).toMatch(/\btranslate:/);
      expect(rule(part)).not.toMatch(/\btransform:/); // transform is the rise's, in motion.css
    }
    expect(rule('slot')).not.toMatch(/(?<![-\w])(width|height|inline-size|block-size):/);
  });

  it('closes the spotlight and fades the card out at once on Next, and keeps the old words until the next target has settled', async () => {
    page('a');
    start(STEPS, 1000);
    await waitFor(() => expect(card()).toBeTruthy());
    const root = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-component="tour"]');
    expect(card().dataset['away']).toBeUndefined();
    press('Next'); // the next target is on no page that is here: the long way
    expect(root()?.dataset['state']).toBe('moving');
    expect(card().dataset['away']).toBe('');
    expect(root()?.querySelector('[data-slot][data-open]')).toBeNull(); // both cut-outs are shut: the dim is whole
    expect(text()).toContain('Step 1 of 3');
    setTimeout(() => page('b-wide'), 200);
    await waitFor(() => expect(root()?.dataset['state']).toBe('shown'), { timeout: 1500 });
    expect(text()).toContain('Step 2 of 3');
    expect(card().dataset['away']).toBeUndefined();
  });

  it('does nothing on a second Next while the card is away, so it cannot count from the wrong step', async () => {
    page('a');
    const run = start(STEPS, 1000);
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    press('Next');
    expect(run.indexes).toEqual([1]);
    setTimeout(() => page('b-wide'), 150);
    await at('Step 2 of 3', { timeout: 1500 });
    expect(run.indexes).toEqual([1]);
  });

  it('keeps one size from step to step: every step\'s words share one cell, only the current one shown', async () => {
    page('a', 'b-wide', 'c');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    const items = (): HTMLElement[] => [...card().querySelectorAll<HTMLElement>('[class*="text"]')].filter((n) => n.querySelector('h2'));
    expect(items()).toHaveLength(3);
    expect(items().map((n) => n.getAttribute('aria-hidden'))).toEqual([null, 'true', 'true']);
    expect(within(card()).getAllByRole('heading')).toHaveLength(1);
    // Next and Done share one cell: the button keeps its size on the last step, and its name is the visible one
    const primary = within(card()).getByRole('button', { name: 'Next' });
    expect(primary.textContent).toContain('Done');
    const css = await moduleCss(new URL('./Tour.module.css', import.meta.url));
    // the words that are not current are transparent, not removed: each keeps its box, and they cross-fade as the card moves
    expect(css).toMatch(/\.text\[aria-hidden="true"\]\s*\{\s*opacity:\s*0/);
    expect(css).toMatch(/\.swap > \[aria-hidden="true"\]\s*\{\s*opacity:\s*0/);
  });

  it('puts the spotlight on whole pixels, edges rounded, so the closed cut-out meets the dim without a seam', async () => {
    const box = page('a');
    (box.firstElementChild as HTMLElement).dataset['box'] = '100.4,60.6,120.4,35.8';
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    expect(['--tour-x', '--tour-y', '--tour-width', '--tour-height'].map((name) => slotVar(name))).toEqual(['100px', '61px', '121px', '35px']); // right 220.8 → 221, bottom 96.4 → 96
  });

  it('opens on the element it found and stays on it: a leftover match of the selectors does not take the spotlight', async () => {
    page('a', 'b-wide', 'b-narrow', 'c');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    expect(slotVar('--tour-x')).toBe('300px'); // b-wide
    // b-wide moves: the spotlight goes with it, and not to b-narrow, which also matches the step
    const wide = document.querySelector<HTMLElement>('[data-tour="b-wide"]');
    if (wide) wide.dataset['box'] = '340,60,120,36';
    act(() => void window.dispatchEvent(new Event('resize')));
    await waitFor(() => expect(slotVar('--tour-x')).toBe('340px'));
  });

  it('is drawn hidden and out of reach until the first step has settled', async () => {
    const box = page('a');
    const target = box.firstElementChild as HTMLElement;
    target.dataset['box'] = '100,900,120,36'; // off screen: it has to be scrolled to, and settle, first
    start();
    const root = document.querySelector<HTMLElement>('[data-component="tour"]');
    expect(root?.dataset['state']).toBe('waiting');
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();
    expect(root?.querySelector('[role="dialog"]')?.hasAttribute('inert')).toBe(true);
    await waitFor(() => expect(card()).toBeTruthy());
    expect(document.querySelector('[inert]')).toBeNull();
  });
});

describe('Tour motion', () => {
  const root = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-component="tour"]');
  const open = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-component="tour"] [data-slot][data-open]');

  it('begins with the dim, and shows the spotlight and the card once it is in', async () => {
    document.documentElement.style.setProperty('--motion-slow', '80ms');
    page('a');
    start();
    expect(root()?.dataset['state']).toBe('waiting'); // the dim is drawn at once and fading in
    expect(root()?.querySelector('[data-motion="fade"]')).toBeTruthy();
    expect(open()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(open()).toBeNull(); // not before the dim has finished
    await waitFor(() => expect(open()).not.toBeNull());
    document.documentElement.style.removeProperty('--motion-slow');
  });

  it('glides the card to the next target on the same page: nothing closes, the cut-outs swap, the words change in the card', async () => {
    page('a', 'b-wide', 'c');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    const first = open();
    expect(first?.dataset['slot']).toBe('0');
    expect(card().dataset['glide']).toBeUndefined();
    press('Next');
    // the target is here, in view: the card never goes away, so it keeps its place in the page until it moves
    expect(root()?.dataset['state']).toBe('shown');
    expect(card().dataset['away']).toBeUndefined();
    await at('Step 2 of 3');
    expect(root()?.dataset['state']).toBe('shown');
    expect(card().dataset['away']).toBeUndefined(); // it never faded out
    expect(card().dataset['glide']).toBe(''); // its translate transitions while it moves
    expect(card().style.cssText + root()?.style.cssText).toContain('--tour-card-x');
    expect(open()?.dataset['slot']).toBe('1'); // the other cut-out opened on the new target
    expect(first?.hasAttribute('data-open')).toBe(false); // and the old one closed in its place
    expect(slotVar('--tour-x')).toBe('300px');
    expect(first?.style.getPropertyValue('--tour-x')).toBe('100px'); // it stayed where it was while it faded
    expect(document.querySelector('[data-component="tour"] [class*="dim"]')?.getAttribute('style')).toContain('clip-path'); // one dim, two cut-outs
    // Back glides the same way, to the first cut-out again (once the card has arrived: a press while it moves is the long way)
    await waitFor(() => expect(card().dataset['glide']).toBeUndefined());
    press('Back');
    await at('Step 1 of 3');
    expect(open()?.dataset['slot']).toBe('0');
  });

  it('stops the card\'s glide transition once it has arrived, so a following target keeps pace', async () => {
    page('a', 'b-wide');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    await waitFor(() => expect(card().dataset['glide']).toBeUndefined());
  });

  it('does not glide to a target that is on another page: the long way, the card fades out and the spotlight closes', async () => {
    page('a');
    start([STEPS[0] as TourStep, { ...(STEPS[1] as TourStep), route: '/goals' }], 1000);
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    expect(root()?.dataset['state']).toBe('moving');
    expect(card().dataset['away']).toBe('');
    expect(open()).toBeNull();
  });

  it('does not glide to a target that is out of view: it is scrolled to the long way', async () => {
    const box = page('a', 'b-wide');
    (box.children[1] as HTMLElement).dataset['box'] = '300,1500,120,36';
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    expect(card().dataset['away']).toBe('');
  });

  it('finishes by fading everything out together, and tells its owner when that is done', async () => {
    document.documentElement.style.setProperty('--motion-base', '60ms');
    page('a');
    const run = start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Skip tour');
    expect(root()?.hasAttribute('data-closing')).toBe(true);
    expect(run.closed).toEqual([]);
    press('Skip tour'); // a second press while it fades changes nothing
    await waitFor(() => expect(run.closed).toEqual(['dismissed']));
    document.documentElement.style.removeProperty('--motion-base');
  });

  it('is a cut under reduced motion: where every duration is 0 the owner is told at once', async () => {
    page('a');
    const run = start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Skip tour');
    expect(run.closed).toEqual(['dismissed']);
  });

  it('holds the dim whole while the two cut-outs cross-fade: the dim is one element, never animated, with both cut-outs in its clip', async () => {
    page('a', 'b-wide');
    start();
    await waitFor(() => expect(card()).toBeTruthy());
    press('Next');
    await at('Step 2 of 3');
    const dim = document.querySelector<HTMLElement>('[data-component="tour"] [class*="dim"]');
    expect(dim?.style.clipPath.match(/M/g)?.length).toBe(3); // the screen, and one hole for each of the two targets
    const css = await moduleCss(new URL('./Tour.module.css', import.meta.url));
    const rule = [...css.matchAll(/\.dim\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
    expect(rule).not.toMatch(/transition|animation|opacity/);
  });
});

describe('the dim\'s cut-outs', () => {
  it('are as far from the target and as round as the slot\'s CSS says (--space-1 and --radius-popover)', async () => {
    const tokens = await moduleCss(new URL('../tokens.css', import.meta.url));
    const px = (name: string): number => Number.parseFloat(new RegExp(`${name}:\\s*([\\d.]+)px`).exec(tokens)?.[1] ?? 'NaN');
    expect([SPOT_PAD, SPOT_RADIUS]).toEqual([px('--space-1'), px('--radius-12')]);
    expect(tokens).toMatch(/--radius-popover:\s*var\(--radius-12\)/);
  });

  it('leave out a second cut-out that overlaps the first, so the dim never fills in where they meet', () => {
    const apart = dimPath([{ left: 0, top: 0, width: 50, height: 20 }, { left: 200, top: 0, width: 50, height: 20 }]);
    const together = dimPath([{ left: 0, top: 0, width: 50, height: 20 }, { left: 20, top: 0, width: 50, height: 20 }]);
    expect(apart.match(/M/g)).toHaveLength(3);
    expect(together.match(/M/g)).toHaveLength(2);
  });
});

describe('placeTourCard', () => {
  const card = { width: 336, height: 180 };
  const screen = { width: 1280, height: 800 };
  const box = (left: number, top: number, width = 120, height = 36) => ({ left, top, width, height });

  it('goes below when there is room, aligned to the target and 12 px away', () => {
    expect(placeTourCard(box(100, 60), card, screen)).toEqual({ top: 108, left: 100, placement: 'bottom' });
  });

  it('goes above when there is no room below', () => {
    expect(placeTourCard(box(100, 700), card, screen)).toEqual({ top: 700 - 12 - 180, left: 100, placement: 'top' });
  });

  it('goes to the side when there is room neither above nor below, and stays inside the margins', () => {
    const tall = placeTourCard(box(100, 20, 120, 760), card, screen);
    expect(tall).toEqual({ top: 20, left: 232, placement: 'end' });
    const right = placeTourCard(box(1000, 20, 200, 760), card, screen);
    expect(right).toEqual({ top: 20, left: 1000 - 12 - 336, placement: 'start' });
  });

  it('keeps the card inside the screen when the target is at its edge', () => {
    expect(placeTourCard(box(1200, 60, 60), card, screen).left).toBe(1280 - 336 - 16);
    expect(placeTourCard(box(-40, 60), card, screen).left).toBe(16);
  });

  it('sits over the lower part of the screen when the target fills it', () => {
    expect(placeTourCard(box(0, 0, 1280, 800), card, screen)).toEqual({ top: 800 - 180 - 16, left: 16, placement: 'over' });
  });
});
