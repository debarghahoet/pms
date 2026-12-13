import { type RefObject, useLayoutEffect } from 'react';
import { prefersReducedMotion } from './media.ts';
import { timeToMs } from './motionMs.ts';

/** What a track's `::before` draws: the selected option's white pill. Its box is the selected option's; it is set as `--mark-x` and `--mark-w`. */
const SELECTED = '[data-selected]';

/**
 * Where a track's mark was when the track went away, by the track's name, and when. A page of routed tabs is drawn again when its tab
 * changes, so the new track is a new element: it takes the mark from where the last one left it, if that was a moment ago.
 */
const left = new Map<string, { x: number; w: number; at: number }>();
const REMEMBER_MS = 1500;

/** A motion token as the page has it now, trimmed, or '' where there is none (no stylesheet). */
const token = (node: Element, name: string): string => getComputedStyle(node).getPropertyValue(name).trim();

/**
 * The selected mark of tabs and segmented controls (ui-standards, Motion: the selected mark glides from the old option to the
 * new one). The mark is the track's `::before`, at rest exactly the selected option's box (`--mark-x`, `--mark-w`), so what a
 * person sees at rest is the selected pill. When the selection changes it glides from the old option: a transform from the old
 * place and width (translate and scaleX from the mark's start edge) to the new, on the compositor over --motion-base with
 * --motion-ease, so nothing lays out again. Where an option's box changes without a selection change (a resize, a font that
 * has loaded) the mark follows at once. Under reduced motion it is a cut.
 *
 * Give the hook the track's ref and what makes the selection change: the selected id. `layout` is anything that changes where
 * the options sit (their words), so the mark is measured again.
 */
export function useSelectionMark(track: RefObject<HTMLElement | null>, selected: string | undefined, layout = ''): void {
  useLayoutEffect(() => {
    const node = track.current;
    if (node === null) return undefined;
    const measure = (): { x: number; w: number } | null => {
      const option = node.querySelector<HTMLElement>(SELECTED);
      if (option === null || option.offsetWidth === 0) return null;
      // the mark starts at the track's start edge: its offset is the distance of the option's start edge from there
      const rtl = getComputedStyle(node).direction === 'rtl';
      const x = rtl ? -(node.clientWidth - (option.offsetLeft + option.offsetWidth)) : option.offsetLeft;
      return { x, w: option.offsetWidth };
    };
    const name = node.getAttribute('aria-label') ?? '';
    const before = name === '' ? undefined : left.get(name);
    let carried = before !== undefined && performance.now() - before.at < REMEMBER_MS ? before : null;
    // a glide in progress: where it began and when it ends, so that a track drawn again mid-glide carries the glide on from its start
    let gliding: { x: number; w: number; until: number } | null = null;
    // Works out where the mark should be and moves it there, gliding when it was somewhere else and something other than a resize moved it.
    const update = (glide: boolean): void => {
      const now = measure();
      if (now === null) return;
      const placed = node.dataset['mark'] === 'ready' ? { x: Number.parseFloat(node.style.getPropertyValue('--mark-x')), w: Number.parseFloat(node.style.getPropertyValue('--mark-w')) } : null;
      const was = placed ?? carried;
      carried = null;
      if (placed !== null && placed.x === now.x && placed.w === now.w) return;
      node.style.setProperty('--mark-x', `${now.x}px`);
      node.style.setProperty('--mark-w', `${now.w}px`);
      node.dataset['mark'] = 'ready';
      const ms = timeToMs(token(node, '--motion-base'));
      const easing = token(node, '--motion-ease');
      if (glide && was !== null && ms > 0 && easing !== '' && !prefersReducedMotion() && typeof node.animate === 'function') {
        gliding = { x: was.x, w: was.w, until: performance.now() + ms };
        node.animate(
          [{ transform: `translateX(${was.x}px) scaleX(${was.w / now.w})` }, { transform: `translateX(${now.x}px) scaleX(1)` }],
          { duration: ms, easing, pseudoElement: '::before' },
        );
      }
    };
    update(true);
    // The options may arrive after this runs (a collection draws them a moment later), and the selected one changes by an attribute
    // on the option: both are seen here, before the next paint. A change of size alone is followed at once.
    const changed = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => update(true));
    changed?.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-selected'] });
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update(false));
    resized?.observe(node);
    return () => {
      changed?.disconnect();
      resized?.disconnect();
      const x = Number.parseFloat(node.style.getPropertyValue('--mark-x'));
      const w = Number.parseFloat(node.style.getPropertyValue('--mark-w'));
      if (name === '') return;
      if (gliding !== null && performance.now() < gliding.until) left.set(name, { x: gliding.x, w: gliding.w, at: performance.now() });
      else if (Number.isFinite(x) && Number.isFinite(w)) left.set(name, { x, w, at: performance.now() });
    };
  }, [track, selected, layout]);
}
