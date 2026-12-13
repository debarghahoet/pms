import { type RefObject, useLayoutEffect } from 'react';
import { prefersReducedMotion } from './media.ts';

/** What a track's `::before` draws: the selected option's white pill. Its box is the selected option's; it is set as `--mark-x` and `--mark-w`. */
const SELECTED = '[data-selected]';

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
    const place = (box: { x: number; w: number }): void => {
      node.style.setProperty('--mark-x', `${box.x}px`);
      node.style.setProperty('--mark-w', `${box.w}px`);
      node.dataset['mark'] = 'ready';
    };
    const was = node.dataset['mark'] === 'ready' ? { x: Number.parseFloat(node.style.getPropertyValue('--mark-x')), w: Number.parseFloat(node.style.getPropertyValue('--mark-w')) } : null;
    const now = measure();
    if (now === null) return undefined;
    place(now);
    const ms = Number.parseFloat(token(node, '--motion-base'));
    const easing = token(node, '--motion-ease');
    if (was !== null && (was.x !== now.x || was.w !== now.w) && ms > 0 && easing !== '' && !prefersReducedMotion() && typeof node.animate === 'function') {
      node.animate(
        [{ transform: `translateX(${was.x}px) scaleX(${was.w / now.w})` }, { transform: `translateX(${now.x}px) scaleX(1)` }],
        { duration: ms, easing, pseudoElement: '::before' },
      );
    }
    if (typeof ResizeObserver === 'undefined') return undefined;
    const follow = new ResizeObserver(() => {
      const next = measure();
      if (next !== null) place(next);
    });
    follow.observe(node);
    return () => follow.disconnect();
  }, [track, selected, layout]);
}
