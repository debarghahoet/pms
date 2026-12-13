// Where a tour's card goes and how its target is found: plain measuring code, no React.

/** The card keeps this far from the screen's edges, and this far from the spotlight (CSS: --space-4, --space-3). */
export const MARGIN = 16;
const GAP = 12;

export interface TourBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}
export type TourPlacement = 'bottom' | 'top' | 'end' | 'start' | 'over';
export interface TourCardPosition {
  readonly top: number;
  readonly left: number;
  readonly placement: TourPlacement;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)));

/**
 * Where the card goes: below the target if there is room, else above, else to the right, else to the left (the
 * other way round in a right-to-left page is the CSS's business: this speaks of physical sides), else over the lower
 * part of the screen. Always inside the screen's margins.
 */
export function placeTourCard(target: TourBox, card: { width: number; height: number }, screen: { width: number; height: number }): TourCardPosition {
  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const across = clamp(target.left, MARGIN, screen.width - card.width - MARGIN);
  const down = clamp(target.top, MARGIN, screen.height - card.height - MARGIN);
  if (screen.height - bottom - GAP - MARGIN >= card.height) return { top: bottom + GAP, left: across, placement: 'bottom' };
  if (target.top - GAP - MARGIN >= card.height) return { top: target.top - GAP - card.height, left: across, placement: 'top' };
  if (screen.width - right - GAP - MARGIN >= card.width) return { top: down, left: right + GAP, placement: 'end' };
  if (target.left - GAP - MARGIN >= card.width) return { top: down, left: target.left - GAP - card.width, placement: 'start' };
  return { top: clamp(screen.height - card.height - MARGIN, MARGIN, screen.height), left: across, placement: 'over' };
}

/** On screen in the sense that matters here: it has a box, and it is not hidden. */
export function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

/** The first element, over the selectors in order, that is on screen. A selector that does not parse matches nothing. */
export function findTourTarget(target: string | readonly string[], onlyFirst = false): HTMLElement | null {
  const selectors = typeof target === 'string' ? [target] : onlyFirst ? target.slice(0, 1) : target;
  for (const selector of selectors) {
    let found: NodeListOf<HTMLElement>;
    try {
      found = document.querySelectorAll<HTMLElement>(selector);
    } catch {
      continue;
    }
    for (const el of found) if (isVisible(el)) return el;
  }
  return null;
}

export const boxOf = (el: HTMLElement): TourBox => {
  const rect = el.getBoundingClientRect();
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
};
export const sameBox = (a: TourBox, b: TourBox): boolean => a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

/** Below 600 px the card is a sheet at the bottom of the screen. */
export const isSheet = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(width < 600px)').matches;

/** The room around a target that the spotlight keeps (CSS: --space-1), and its corner (CSS: --radius-popover). tokens.css has both; a test reads them. */
export const SPOT_PAD = 4;
export const SPOT_RADIUS = 12;

/** The target's box with the spotlight's room around it. */
export const padded = (box: TourBox): TourBox => ({ left: box.left - SPOT_PAD, top: box.top - SPOT_PAD, width: box.width + 2 * SPOT_PAD, height: box.height + 2 * SPOT_PAD });

/** Whether two boxes share any area. */
export const overlaps = (a: TourBox, b: TourBox): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

const round = (box: TourBox): string => {
  const { left: x, top: y, width: w, height: h } = box;
  const r = Math.min(SPOT_RADIUS, w / 2, h / 2);
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
};

/**
 * The dim as a `clip-path`: the whole screen less each target's room (up to two: the target the spotlight is leaving and the one it
 * is coming to, so the dim itself is one surface that never changes while the two cut-outs fade). Even-odd, so a cut-out is a hole;
 * two that overlap would fill in where they meet, so the second is left out (its spotlight then closes at once).
 */
export function dimPath(boxes: readonly (TourBox | null)[]): string {
  const holes: TourBox[] = [];
  for (const box of boxes) {
    if (box === null) continue;
    const room = padded(box);
    if (holes.every((hole) => !overlaps(hole, room))) holes.push(room);
  }
  const big = 100000;
  return `path(evenodd, "M${-big} ${-big}H${big}V${big}H${-big}Z${holes.map(round).join('')}")`;
}
