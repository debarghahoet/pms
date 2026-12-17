// The arithmetic of a scroll area's thumb and edge fades, with no DOM: where the thumb sits for a scroll position, and which edges
// have more content past them. Pure, so it is tested without a browser.

/** The thumb's least length in px, so a very long list still has something to grab. */
export const THUMB_MIN = 24;

export interface Thumb {
  /** The thumb's length along the scroll axis, px. */
  readonly size: number;
  /** How far from the start of the track it sits, px. */
  readonly offset: number;
  /** The scroll distance one px of thumb travel stands for. */
  readonly ratio: number;
}

/**
 * The thumb for a viewport `client` px long over `scroll` px of content, scrolled `position` px. Null when the content fits: no
 * thumb is drawn and nothing scrolls.
 */
export function thumbOf(client: number, scroll: number, position: number): Thumb | null {
  if (!(client > 0) || !(scroll > client + 1)) return null;
  const size = Math.max(THUMB_MIN, Math.round((client * client) / scroll));
  const travel = client - size;
  const range = scroll - client;
  const at = Math.min(Math.max(position, 0), range);
  return { size, offset: Math.round((travel * at) / range), ratio: range / travel };
}

export interface Edges {
  /** More content before the start (above, or to the left). */
  readonly start: boolean;
  /** More content after the end. */
  readonly end: boolean;
}

/** Which edges have more content past them, within a px of slack for rounding. */
export function edgesOf(client: number, scroll: number, position: number): Edges {
  if (!(scroll > client + 1)) return { start: false, end: false };
  return { start: position > 1, end: position < scroll - client - 1 };
}

/**
 * The edges whose fade lies over a focused item: the item (its `start` and `end` along the scroll axis, in the same px as the view's) reaches
 * into the `fade` px at an edge of the view. Those fades are put out while the item has keyboard focus, so its ring is never under one.
 */
export function fadesOver(item: { start: number; end: number }, view: { start: number; end: number }, fade: number): Edges {
  return { start: item.start < view.start + fade, end: item.end > view.end - fade };
}
