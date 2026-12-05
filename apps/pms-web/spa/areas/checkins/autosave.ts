// The editor's autosave (UX-11; 12 CMP-38 `draft`; 08 §7.1, §7.3 API-015): it saves only on change, at most once
// every 10 seconds, so at most the last 10 seconds of typing are ever unsaved (09 §3.10). One write is in flight at a
// time, each sent with the version the last answer gave (`If-Match`), so the editor never conflicts with itself.
// A stale version is the other tab's (409 CONFLICT_STALE): the controller stops and the page asks the person.
// Plain TypeScript: the page owns the words and the dialog. TODO(AG-09 CMP-38): FormShell's `draft` variant takes
// this over when it lands.

/** UX-11: at most one save every 10 seconds. */
export const AUTOSAVE_INTERVAL_MS = 10_000;
/** 09 §3.10: after a failure, try again quietly at most once a minute. */
export const AUTOSAVE_RETRY_MS = 60_000;

export type SaveStatus =
  | { kind: 'idle' } // nothing saved yet this visit, and no draft before it
  | { kind: 'saving' }
  | { kind: 'saved'; at: string } // the answer's `savedAt`
  | { kind: 'failed' } // kept, and tried again
  | { kind: 'conflict' }; // another tab saved first; nothing is sent until `resume`

export interface Saved {
  version: number;
  savedAt: string;
}

export interface Timers {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const REAL_TIMERS: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface AutosaveOptions<B> {
  /** The record's version as the page loaded it. */
  version: number;
  save: (body: B, version: number) => Promise<Saved>;
  /** True for 409 CONFLICT_STALE. */
  isConflict: (error: unknown) => boolean;
  onStatus: (status: SaveStatus) => void;
  /** The stale write's error: its `details` may carry the current record (08 §7.2). */
  onConflict: (error: unknown) => void;
  intervalMs?: number;
  retryMs?: number;
  timers?: Timers;
}

export interface Autosave<B> {
  /** The person changed something: save `body` within the interval. */
  change(body: B): void;
  /** Stop starting saves, wait for the one in flight, and give the version to write against next (a submit). */
  hold(): Promise<number>;
  /** Start saving again after `hold`, from `version` if the write in between moved it. */
  release(version?: number): void;
  /**
   * After a conflict, the autosave's or a held submit's: carry on from the server's `version`; with `body`, save it
   * now ("Keep this one").
   */
  resume(version: number, body?: B): void;
  /** Never save again (submitted or discarded). */
  stop(): void;
  /** The page is going: send what's unsaved now, without waiting for the interval (UX-11), then stop. */
  leave(): void;
  readonly version: number;
}

export function createAutosave<B>(options: AutosaveOptions<B>): Autosave<B> {
  const { save, isConflict, onStatus, onConflict, intervalMs = AUTOSAVE_INTERVAL_MS, retryMs = AUTOSAVE_RETRY_MS, timers = REAL_TIMERS } = options;
  let version = options.version;
  let pending: { body: B; json: string } | null = null;
  let lastJson: string | null = null; // what the server holds as far as this tab knows
  let inFlight: Promise<void> | null = null;
  let timer: unknown = null;
  let held = false;
  let conflicted = false;
  let stopped = false;

  const status = (next: SaveStatus) => {
    if (!stopped) onStatus(next);
  };

  const schedule = (ms: number) => {
    if (timer !== null || stopped || held || conflicted || !pending) return;
    timer = timers.set(() => {
      timer = null;
      run();
    }, ms);
  };

  const run = () => {
    if (!pending || inFlight || stopped || held || conflicted) return;
    const { body, json } = pending;
    pending = null;
    if (json === lastJson) return; // changed and changed back: nothing to save
    status({ kind: 'saving' });
    inFlight = save(body, version).then(
      (saved) => {
        inFlight = null;
        version = saved.version;
        lastJson = json;
        status({ kind: 'saved', at: saved.savedAt });
        schedule(intervalMs); // what changed while this one was on its way
      },
      (error: unknown) => {
        inFlight = null;
        pending ??= { body, json }; // never lost: the newer change, or this one again
        if (isConflict(error)) {
          conflicted = true;
          status({ kind: 'conflict' });
          if (!stopped) onConflict(error);
          return;
        }
        status({ kind: 'failed' });
        schedule(retryMs);
      },
    );
  };

  const stop = () => {
    stopped = true;
    pending = null;
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  return {
    change(body) {
      if (stopped) return;
      pending = { body, json: JSON.stringify(body) };
      if (!inFlight) schedule(intervalMs);
    },
    async hold() {
      held = true;
      if (timer !== null) timers.clear(timer);
      timer = null;
      await inFlight;
      return version;
    },
    release(next) {
      held = false;
      if (next !== undefined) version = next;
      schedule(intervalMs);
    },
    resume(next, body) {
      conflicted = false;
      held = false;
      version = next;
      lastJson = null;
      pending = body === undefined ? null : { body, json: JSON.stringify(body) };
      if (body !== undefined) run();
    },
    stop,
    leave() {
      const unsaved = conflicted || held || stopped ? null : pending;
      stop();
      const send = () => {
        if (unsaved && unsaved.json !== lastJson) save(unsaved.body, version).catch(() => {}); // nobody is left to tell
      };
      if (inFlight) void inFlight.then(send);
      else send();
    },
    get version() {
      return version;
    },
  };
}
