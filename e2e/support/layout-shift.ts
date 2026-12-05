// The layout-shift probe (11 §12.1, D96). CLS must be 0.000 on every journey (11 §11.1):
// every `layout-shift` entry whose hadRecentInput is false fails the journey, however small.
import type { Page } from '@playwright/test';

export type Shift = {
  /** The entry's layout-shift score. */
  value: number;
  /** Milliseconds from the start of the document the shift happened in. */
  at: number;
  /** The shifted nodes, as `tag` or `tag[data-component]`. */
  nodes: string[];
  /** The path of the document when the shift happened. */
  path: string;
};

/** A shift with an id that is unique across the journey's documents, so the two channels below can merge. */
type Recorded = { id: string; shift: Shift };

declare global {
  interface Window {
    /** Installed by the probe in every top-level document: this document's shifts so far. */
    __pmsReadShifts?: () => Recorded[];
    /** Exposed by Playwright: streams each shift to the test process as it is recorded. */
    __pmsShiftSeen?: (recorded: Recorded) => Promise<void>;
  }
}

// Shifts streamed to the test process, per page. The browser only holds the current document's
// entries, so without this a full navigation would lose the shifts of the document it left.
// (A binding call made during `pagehide` is dropped, so the hand-over happens as each shift is recorded.)
const streamed = new WeakMap<Page, Map<string, Shift>>();

/** Records every layout shift that had no recent input, from before the first paint, across navigations. */
export async function installShiftProbe(page: Page): Promise<void> {
  if (streamed.has(page)) return;
  const kept = new Map<string, Shift>();
  streamed.set(page, kept);
  await page.exposeBinding('__pmsShiftSeen', (_source, recorded: Recorded) => {
    kept.set(recorded.id, recorded.shift);
  });
  await page.addInitScript(() => {
    if (window !== window.top) return; // the journey's document, not its frames
    type LayoutShift = PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources: ReadonlyArray<{ node: Node | null }>;
    };
    const doc = `${performance.timeOrigin}-${Math.random().toString(36).slice(2)}`;
    const recorded: Recorded[] = [];
    const name = (n: Node | null) =>
      n instanceof Element
        ? n.tagName.toLowerCase() + (n.getAttribute('data-component') ? `[${n.getAttribute('data-component')}]` : '')
        : String(n?.nodeName);
    const record = (entries: PerformanceEntryList) => {
      for (const e of entries as LayoutShift[]) {
        if (e.hadRecentInput) continue;
        const r: Recorded = {
          id: `${doc}-${recorded.length}`,
          shift: { value: e.value, at: Math.round(e.startTime), nodes: e.sources.map((s) => name(s.node)), path: location.pathname },
        };
        recorded.push(r);
        void window.__pmsShiftSeen?.(r);
      }
    };
    const observer = new PerformanceObserver((list) => record(list.getEntries()));
    observer.observe({ type: 'layout-shift', buffered: true });
    // takeRecords() hands over entries the callback has not seen yet
    Object.defineProperty(window, '__pmsReadShifts', { value: () => (record(observer.takeRecords()), recorded) });
  });
}

/** Every shift so far in this page's journey: those streamed from earlier documents, then the current document's. */
export async function readShifts(page: Page): Promise<Shift[]> {
  const kept = streamed.get(page);
  if (!kept) throw new Error('The layout-shift probe is not installed on this page: call installShiftProbe(page) first.');
  // The page never navigated: no document, so nothing to read (an API-only test).
  if (page.url() === 'about:blank') return [...kept.values()];
  // wait two frames, so a shift caused by the last change has been reported
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const current = await page.evaluate(() => window.__pmsReadShifts?.() ?? null);
  if (current === null) throw new Error(`The layout-shift probe is not running on ${page.url()}.`);
  const all = new Map(kept);
  for (const r of current) all.set(r.id, r.shift);
  return [...all.values()];
}

/** The sum of the shift scores: the journey's CLS without session windows (stricter than published CLS, 11 §11.1). */
export function layoutShiftScore(shifts: readonly Shift[]): number {
  return shifts.reduce((sum, s) => sum + s.value, 0);
}
