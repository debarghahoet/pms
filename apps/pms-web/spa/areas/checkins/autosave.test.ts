// UX-11's autosave: on change only, at most once every 10 seconds, one write in flight, each with the version the
// last answer gave; a stale version stops it until the person chooses (12 CMP-38; 08 §7.1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_INTERVAL_MS, AUTOSAVE_RETRY_MS, type Saved, type SaveStatus, createAutosave } from './autosave.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

class Stale extends Error {}

/** A server that answers each save when the test says, and remembers what it was sent. */
function server() {
  const sent: Array<{ body: string; version: number }> = [];
  const replies: Array<{ resolve: (saved: Saved) => void; reject: (error: unknown) => void }> = [];
  let version = 3;
  return {
    sent,
    save: (body: string, ifMatch: number) => {
      sent.push({ body, version: ifMatch });
      return new Promise<Saved>((resolve, reject) => replies.push({ resolve, reject }));
    },
    ok: async (at = '2027-02-24T05:12:00.000Z') => {
      version += 1;
      replies.shift()!.resolve({ version, savedAt: at });
      await vi.advanceTimersByTimeAsync(0);
    },
    fail: async (error: unknown = new Error('no answer')) => {
      replies.shift()!.reject(error);
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

function setup() {
  const api = server();
  const statuses: SaveStatus[] = [];
  const onConflict = vi.fn();
  const autosave = createAutosave<string>({
    version: 3,
    save: api.save,
    isConflict: (error) => error instanceof Stale,
    onStatus: (status) => statuses.push(status),
    onConflict,
  });
  return { api, statuses, onConflict, autosave, last: () => statuses.at(-1) };
}

describe('autosave (UX-11)', () => {
  it('saves 10 seconds after the first change, with the latest text and the loaded version', async () => {
    const { api, autosave, last } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS - 1);
    autosave.change('ab');
    expect(api.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.sent).toEqual([{ body: 'ab', version: 3 }]);
    expect(last()).toEqual({ kind: 'saving' });
    await api.ok('2027-02-24T05:12:00.000Z');
    expect(last()).toEqual({ kind: 'saved', at: '2027-02-24T05:12:00.000Z' });
    expect(autosave.version).toBe(4);
  });

  it('never has two saves in flight: a change during one waits, then goes with its version', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    autosave.change('ab');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 3);
    expect(api.sent).toHaveLength(1);
    await api.ok();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    expect(api.sent).toEqual([
      { body: 'a', version: 3 },
      { body: 'ab', version: 4 },
    ]);
  });

  it('sends nothing when the text is back to what was saved, or nothing changed', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    await api.ok();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 2);
    expect(api.sent).toHaveLength(1);
  });

  it('keeps the text after a failure, says so, and tries again a minute later', async () => {
    const { api, autosave, last } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    await api.fail();
    expect(last()).toEqual({ kind: 'failed' });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS - 1);
    expect(api.sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.sent.map((s) => s.body)).toEqual(['a', 'a']);
    await api.ok();
    expect(last()?.kind).toBe('saved');
  });

  it('retries with the newest text when it changed meanwhile', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    autosave.change('ab');
    await api.fail();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
    expect(api.sent.map((s) => s.body)).toEqual(['a', 'ab']);
  });

  it('stops on a stale version, asks once, and sends nothing until resumed', async () => {
    const { api, autosave, last, onConflict } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    await api.fail(new Stale());
    expect(last()).toEqual({ kind: 'conflict' });
    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(onConflict.mock.calls[0]?.[0]).toBeInstanceOf(Stale);
    autosave.change('ab');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS * 2);
    expect(api.sent).toHaveLength(1);
  });

  it('"Keep this one": saves the page\'s text at once over the version the other tab made', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    await api.fail(new Stale());
    autosave.resume(9, 'a');
    expect(api.sent.at(-1)).toEqual({ body: 'a', version: 9 });
  });

  it('"Load that version": carries on from the other version, saving only the next change', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    await api.fail(new Stale());
    autosave.resume(9);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 2);
    expect(api.sent).toHaveLength(1);
    autosave.change('theirs, then mine');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    expect(api.sent.at(-1)).toEqual({ body: 'theirs, then mine', version: 9 });
  });

  it('holds for a submit: waits for the save in flight, gives its version, and starts nothing meanwhile', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    autosave.change('ab');
    let version = 0;
    const held = autosave.hold().then((v) => {
      version = v;
    });
    await api.ok();
    await held;
    expect(version).toBe(4);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 2);
    expect(api.sent).toHaveLength(1);
    autosave.release();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    expect(api.sent.at(-1)).toEqual({ body: 'ab', version: 4 });
  });

  it('carries on after a submit it held met a stale version, once the person chooses', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await autosave.hold(); // the submit answered 409 CONFLICT_STALE
    autosave.resume(9, 'a');
    expect(api.sent).toEqual([{ body: 'a', version: 9 }]);
  });

  it('sends what is unsaved at once when the page goes, after the save in flight, and nothing more', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS);
    autosave.change('ab');
    autosave.leave();
    expect(api.sent).toHaveLength(1);
    await api.ok();
    expect(api.sent.at(-1)).toEqual({ body: 'ab', version: 4 });
    autosave.change('abc');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
    expect(api.sent).toHaveLength(2);
  });

  it('sends nothing when the page goes with everything saved', async () => {
    const { api, autosave } = setup();
    autosave.leave();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
    expect(api.sent).toEqual([]);
  });

  it('never saves again once stopped', async () => {
    const { api, autosave } = setup();
    autosave.change('a');
    autosave.stop();
    autosave.change('ab');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
    expect(api.sent).toEqual([]);
  });
});
