import { useEffect } from 'react';

export type Politeness = 'polite' | 'assertive';

/** CMP-19: a message repeated within a second is said once. */
export const ANNOUNCE_DEDUPE_MS = 1000;
/** A spoken message leaves the region after this, so the region never grows. */
export const ANNOUNCE_CLEAR_MS = 7000;
/** A region created on demand waits this long before its first message, or screen readers miss it. */
export const ANNOUNCE_FIRST_DELAY_MS = 100;

// The same box as React Aria's VisuallyHidden (11 §13.2). Inline, because these nodes live outside React.
const VISUALLY_HIDDEN: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: '0',
  border: '0',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

interface Regions { root: HTMLElement; polite: HTMLElement; assertive: HTMLElement }

let regions: Regions | null = null;
const last = new Map<Politeness, { message: string; at: number }>();
const timers = new Set<ReturnType<typeof setTimeout>>();

function later(fn: () => void, ms: number): void {
  const t = setTimeout(() => {
    timers.delete(t);
    fn();
  }, ms);
  timers.add(t);
}

function region(politeness: Politeness): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('role', 'log');
  el.setAttribute('aria-live', politeness);
  el.setAttribute('aria-relevant', 'additions');
  el.dataset['politeness'] = politeness;
  return el;
}

/** Creates the two regions now, if they don't exist. `<LiveAnnouncer />` calls it when the shell mounts. */
export function mountAnnouncer(): void {
  if (regions?.root.isConnected) return;
  const root = document.createElement('div');
  root.dataset['component'] = 'live-announcer';
  // A React Aria modal makes everything outside it inert, except live announcers marked like this
  // one. Without it, nothing said while a Dialog is open would be heard. Set before the node is
  // added, so a modal that is already open sees it too.
  root.dataset['liveAnnouncer'] = 'true';
  Object.assign(root.style, VISUALLY_HIDDEN);
  const polite = region('polite');
  const assertive = region('assertive');
  root.append(polite, assertive);
  document.body.append(root);
  regions = { root, polite, assertive };
}

/** Removes the regions and forgets recent messages (tests, and a full sign-out). */
export function unmountAnnouncer(): void {
  for (const t of timers) clearTimeout(t);
  timers.clear();
  regions?.root.remove();
  regions = null;
  last.clear();
}

/**
 * CMP-19. Says `message` through a visually hidden live region; never moves focus. Polite is for
 * autosave, "Copied", counts near the limit, upload progress and result counts (09 §10.4); v1 has
 * no assertive use, since the paused banner and session warning use `role="alert"` on themselves.
 */
export function announce(message: string, politeness: Politeness = 'polite'): void {
  const text = message.trim();
  if (!text) return;
  const now = performance.now();
  const prev = last.get(politeness);
  if (prev && prev.message === text && now - prev.at < ANNOUNCE_DEDUPE_MS) return;
  last.set(politeness, { message: text, at: now });

  const fresh = !regions?.root.isConnected;
  mountAnnouncer();
  const write = (): void => {
    const target = regions?.[politeness];
    if (!target) return;
    // a new node each time, so the same words said again later are an addition and are spoken
    const node = document.createElement('div');
    node.textContent = text;
    target.append(node);
    later(() => node.remove(), ANNOUNCE_CLEAR_MS);
  };
  if (fresh) later(write, ANNOUNCE_FIRST_DELAY_MS);
  else write();
}

/** Mount once in the app shell, so the regions exist before the first message (CMP-19). Renders nothing. */
export function LiveAnnouncer(): null {
  useEffect(() => mountAnnouncer(), []);
  return null;
}
