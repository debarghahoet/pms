// The draft's autosave (UX-11): when it writes, in what order, and what it says. Plain code, no React.

/** UX-11: a changed draft saves at most once every 10 seconds. */
export const SAVE_EVERY_MS = 10_000;

/** UX-11's three status strings. The time comes written out by the caller's shared formatter ("10:42 IST", 09 §9.4). */
export const SAVE_STATUS = {
  saving: 'Saving…',
  saved: (time: string): string => `Saved ${time}`,
  failed: 'Not saved: retrying',
} as const;

export interface Live<T> {
  draft: T;
  onSave: ((draft: T) => Promise<string>) | undefined;
  /** `blockedReasonId` is set: paused, read-only mode or a conflict being decided. */
  blocked: boolean;
}

/** The autosave engine: plain state in a closure, because timers and saves outlive renders. */
export function createAutosave<T>(first: T, live: { current: Live<T> }, setStatus: (status: string) => void) {
  let saved = JSON.stringify(first);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flight: Promise<void> | null = null;
  let stopped = false; // sent or discarded: nothing more to write
  let sending = false; // a submit is under way: it writes any change itself, just before it sends
  let attached = true; // false once the form has left the page: no timed tries after its last save

  const dirty = (): boolean => !stopped && live.current.onSave !== undefined && JSON.stringify(live.current.draft) !== saved;
  const cancel = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };
  /** Trailing: 10 s after the first change since the last save began, so never two timed saves within 10 s. */
  const schedule = (): void => {
    if (timer !== undefined || !attached || sending || live.current.blocked || !dirty()) return;
    timer = setTimeout(() => {
      timer = undefined;
      void save();
    }, SAVE_EVERY_MS);
  };
  /** Starts the write in the same task, so anything after it (a submit) finds it in flight. */
  function write(): Promise<void> {
    cancel();
    if (flight) return flight.then(write); // one at a time: each If-Match needs the version the last save returned
    const { draft, onSave, blocked } = live.current;
    if (blocked || !onSave || !dirty()) return Promise.resolve();
    const json = JSON.stringify(draft);
    setStatus(SAVE_STATUS.saving);
    const run = onSave(draft)
      .then(
        (time) => {
          saved = json;
          setStatus(SAVE_STATUS.saved(time));
        },
        () => setStatus(SAVE_STATUS.failed),
      )
      .finally(() => {
        flight = null;
        schedule(); // a failure retries; changes made meanwhile wait their 10 s
      });
    flight = run;
    return run;
  }
  /** Any save but a submit's own: none while a submit is under way, since its If-Match must stay current. */
  const save = (): Promise<void> => (sending ? Promise.resolve() : write());
  /**
   * Submitting forces a save (UX-11, 12 CMP-38): a save in flight settles, then any change since is written, so a
   * refused submit loses nothing. It resolves even when that save fails: the submit carries the content too.
   */
  const flush = async (): Promise<void> => {
    sending = true;
    cancel();
    while (flight) await flight;
    await write();
  };
  /** The submit was refused: saving carries on. */
  const resume = (): void => {
    sending = false;
    schedule();
  };
  const stop = (): void => {
    stopped = true;
    cancel();
  };
  /** Mounted, or mounted again after StrictMode's trial unmount. */
  const attach = (): void => {
    attached = true;
    schedule();
  };
  /** The form has left the page (a route change): one save now, and no timed retries once it is gone. */
  const detach = (): void => {
    attached = false;
    cancel();
    void save();
  };
  return { schedule, save, flush, resume, cancel, stop, attach, detach, dirty, busy: (): boolean => flight !== null };
}
