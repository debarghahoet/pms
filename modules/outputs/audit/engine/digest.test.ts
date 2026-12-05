// JOB-19's rules (08 §9.6, AZ-104) on an in-memory table: `tick` wires plan and fold as jobs.ts
// does, so each rule is checked here without D1; test/digest.worker.test.ts runs the real statements.
import { AppError } from '@pms/platform/errors';
import { addDays, addMs, type IsoDate, type IsoInstant, istStartUtc } from '@pms/platform/time';
import { describe, expect, it } from 'vitest';
import { canonicalLine, chainLink, GENESIS_CHAIN } from './chain.ts';
import {
  type ChainState,
  type DigestRow,
  digestRow,
  type EventRow,
  foldDigest,
  foldVerify,
  lastSettledDay,
  parseCursor,
  planTick,
  START_CURSOR,
  type TickOutcome,
} from './digest.ts';
import { Sha256, sha256Hex } from './sha256.ts';

// 2027-01-11 and 2027-01-18 are Mondays.
const MON0 = '2027-01-11' as IsoDate;
const TUE = '2027-01-12' as IsoDate;
const WED = '2027-01-13' as IsoDate;
const THU = '2027-01-14' as IsoDate;
const SAT = '2027-01-16' as IsoDate;
const SUN = '2027-01-17' as IsoDate;
const MON = '2027-01-18' as IsoDate;
const EMPTY_SHA = new Sha256().state();

/** An IST wall-clock time on a day, as a UTC instant. */
const ist = (day: IsoDate, h: number, m = 0): IsoInstant => addMs(istStartUtc(day), (h * 60 + m) * 60_000);
/** JOB-19's scheduled time on a day. */
const jobAt = (day: IsoDate) => ist(day, 0, 15);

function ev(seq: number, occurredAt: IsoInstant, details = '{}'): EventRow {
  return {
    seq,
    event_id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    occurred_at: occurredAt,
    actor_type: 'system',
    actor_person_ref: null,
    on_behalf_of_ref: null,
    session_id_hash: null,
    request_id: `req-${seq}`,
    ip_prefix: null,
    ua_hash: null,
    action: 'cycle.open',
    resource_type: 'cycle',
    resource_ids_json: '[]',
    subject_person_ref: null,
    programme_id: null,
    cycle_id: null,
    basis: null,
    grant_id: null,
    decision: 'allow',
    reason_code: null,
    details_json: details,
    dedupe_key: null,
  };
}

const dayHash = (rows: readonly EventRow[]) => sha256Hex(rows.map(canonicalLine).join(''));
const seqOf = (r: EventRow) => r.seq as number;

interface Table {
  events: EventRow[];
  digests: DigestRow[];
}

/** One tick against the table, wired as jobs.ts wires it. */
function tick(table: Table, cursorJson: string, now: IsoInstant, chunk: number): TickOutcome {
  const cursor = parseCursor(cursorJson);
  const days = [...table.digests].sort((a, b) => a.dayIst.localeCompare(b.dayIst));
  const first = table.events[0];
  const state: ChainState = {
    tip: days.at(-1) ?? null,
    head: days[0] ?? null,
    firstEvent: first ? { seq: seqOf(first), occurredAt: String(first.occurred_at) } : null,
    window: cursor.phase === 'verify' ? days.filter((d) => d.dayIst >= addDays(cursor.from, -1) && d.dayIst <= cursor.to) : [],
  };
  const plan = planTick(cursor, state, now);
  if (plan.kind === 'none') return plan.outcome;
  if (plan.kind === 'digest') return foldDigest(plan, table.events.filter((e) => seqOf(e) > plan.cursor.after).slice(0, chunk), chunk, now);
  const page = table.events.filter((e) => seqOf(e) > plan.after && seqOf(e) <= plan.row.lastSeq).slice(0, chunk);
  return foldVerify(plan, page, chunk);
}

/** Ticks until the run is done, storing each digested day; returns every outcome. */
function run(table: Table, now: IsoInstant, chunk = 2, cursor = START_CURSOR): TickOutcome[] {
  const outcomes: TickOutcome[] = [];
  for (let i = 0; i < 200; i++) {
    const out = tick(table, cursor, now, chunk);
    if (out.digest) table.digests.push(out.digest.row);
    outcomes.push(out);
    if (out.done) return outcomes;
    cursor = out.cursor;
  }
  throw new Error('the run did not finish');
}

const digested = (outcomes: readonly TickOutcome[]) => outcomes.flatMap((o) => (o.digest ? [o.digest.row] : []));
const verified = (outcomes: readonly TickOutcome[]) => outcomes.flatMap((o) => (o.recompute ? [o.recompute] : []));

function reason(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e.reason;
    throw e;
  }
  return undefined;
}

describe('lastSettledDay', () => {
  it('is yesterday from 00:15 IST, and the day before until then', () => {
    expect(lastSettledDay(jobAt(WED))).toBe(TUE);
    expect(lastSettledDay(addMs(jobAt(WED), -1))).toBe(MON0);
  });
});

describe('parseCursor', () => {
  const digest = { phase: 'digest', day: TUE, prevChain: GENESIS_CHAIN, firstSeq: 1, after: 2, count: 2, sha: new Sha256().update('x').state() };
  const verify = { phase: 'verify', from: MON0, to: SUN, day: TUE, after: null, count: 0, sha: EMPTY_SHA };

  it('reads back the cursors the job writes', () => {
    expect(parseCursor(JSON.stringify(digest))).toEqual(digest);
    expect(parseCursor(JSON.stringify(verify))).toEqual(verify);
    expect(parseCursor(JSON.stringify({ ...verify, after: 40, count: 3 }))).toMatchObject({ after: 40, count: 3 });
  });

  it('starts again from audit_digest on anything else', () => {
    const broken = [
      { phase: 'other' },
      { day: '2027-02-30' },
      { prevChain: '0' },
      { firstSeq: 0, after: 0, count: 0 },
      { after: -1 },
      { count: 3 },
      { sha: { h: [], tail: '', length: 0 } },
    ].map((patch) => JSON.stringify({ ...digest, ...patch }));
    const brokenVerify = [{ from: MON }, { day: MON }, { after: 'x' }].map((patch) => JSON.stringify({ ...verify, ...patch }));
    for (const json of ['', 'not json', 'null', '[]', '"digest"', START_CURSOR, ...broken, ...brokenVerify]) {
      expect(parseCursor(json)).toEqual({ phase: 'start' });
    }
  });
});

describe('the digest phase', () => {
  it('waits for the first event, and starts the chain at its day from the 32 zero bytes', () => {
    expect(run({ events: [], digests: [] }, jobAt(WED))).toEqual([{ cursor: START_CURSOR, done: true }]);
    const table: Table = { events: [ev(1, ist(TUE, 9)), ev(2, ist(TUE, 10))], digests: [] };
    expect(digested(run(table, jobAt(WED)))).toEqual([
      { dayIst: TUE, firstSeq: 1, lastSeq: 2, eventCount: 2, prevChainSha256: GENESIS_CHAIN, chainSha256: chainLink(GENESIS_CHAIN, dayHash(table.events)) },
    ]);
  });

  it('digests a day only once it has settled, at 00:15 IST the next day', () => {
    const table: Table = { events: [ev(1, ist(TUE, 9))], digests: [] };
    expect(digested(run(table, addMs(jobAt(WED), -1)))).toEqual([]);
    expect(digested(run(table, jobAt(WED))).map((d) => d.dayIst)).toEqual([TUE]);
  });

  it('keeps the running hash across pages, and a day of exactly one or two pages ends at the next', () => {
    for (const n of [2, 4, 5]) {
      const events = Array.from({ length: n }, (_, i) => ev(i + 1, ist(TUE, 9, i)));
      const outcomes = run({ events, digests: [] }, jobAt(WED), 2);
      expect(outcomes.filter((o) => !o.digest && !o.done)).toHaveLength(Math.floor(n / 2));
      expect(digested(outcomes)).toEqual([expect.objectContaining({ lastSeq: n, eventCount: n, chainSha256: chainLink(GENESIS_CHAIN, dayHash(events)) })]);
    }
  });

  it('ends a day before the first event stamped on a later day, so a late commit joins the later day', () => {
    // seq 3 was stamped before midnight but committed after seq 2, stamped after it.
    const events = [ev(1, ist(TUE, 23, 58)), ev(2, ist(WED, 0, 0)), ev(3, ist(TUE, 23, 59)), ev(4, ist(WED, 9))];
    const days = digested(run({ events, digests: [] }, jobAt(THU)));
    expect(days.map((d) => [d.dayIst, d.firstSeq, d.lastSeq, d.eventCount])).toEqual([
      [TUE, 1, 1, 1],
      [WED, 2, 4, 3],
    ]);
    expect(days[1]?.chainSha256).toBe(chainLink(days[0]?.chainSha256 ?? '', dayHash(events.slice(1))));
  });

  it('catches up one day a tick, writing a row for a day with no events', () => {
    const events = [ev(1, ist(TUE, 9)), ev(2, ist(SAT, 9))];
    const table: Table = { events, digests: [] };
    const outcomes = run(table, jobAt(SUN));
    expect(outcomes.map((o) => o.digest?.row.dayIst)).toEqual([TUE, WED, THU, '2027-01-15', SAT]);
    expect(outcomes.at(-1)?.done).toBe(true);
    const [tue, wed, thu] = table.digests;
    expect(wed).toEqual({ dayIst: WED, firstSeq: 2, lastSeq: 1, eventCount: 0, prevChainSha256: tue?.chainSha256, chainSha256: chainLink(tue?.chainSha256 ?? '', sha256Hex('')) });
    expect(thu).toMatchObject({ firstSeq: 2, lastSeq: 1, eventCount: 0, prevChainSha256: wed?.chainSha256 });
    expect(table.digests.at(-1)).toMatchObject({ dayIst: SAT, firstSeq: 2, lastSeq: 2, eventCount: 1 });
  });

  it('continues a cursor that fits the chain, and restarts one that does not', () => {
    const events = [ev(1, ist(TUE, 9)), ev(2, ist(TUE, 10)), ev(3, ist(TUE, 11)), ev(4, ist(WED, 9))];
    const mid = tick({ events, digests: [] }, START_CURSOR, jobAt(THU), 2);
    expect(parseCursor(mid.cursor)).toMatchObject({ phase: 'digest', day: TUE, after: 2, count: 2 });
    const resumed = digested(run({ events, digests: [] }, jobAt(THU), 2, mid.cursor));
    expect(resumed.map((d) => [d.dayIst, d.eventCount])).toEqual([
      [TUE, 3],
      [WED, 1],
    ]);
    expect(resumed[0]?.chainSha256).toBe(chainLink(GENESIS_CHAIN, dayHash(events.slice(0, 3))));
    // The same cursor after another run has digested Tuesday: this run moves on to Wednesday.
    const other: Table = { events, digests: [] };
    run(other, jobAt(WED), 2);
    expect(tick(other, mid.cursor, jobAt(THU), 2).digest?.row).toMatchObject({ dayIst: WED, firstSeq: 4, lastSeq: 4, eventCount: 1 });
  });

  it('stops on an event it cannot read, rather than digest around it', () => {
    const bad = [{ ...ev(1, ist(TUE, 9)), occurred_at: 'yesterday' }, { ...ev(1, ist(TUE, 9)), details_json: new Uint8Array([1]) }];
    for (const row of bad) expect(reason(() => run({ events: [row], digests: [] }, jobAt(WED)))).toBe('audit_event_unreadable');
  });
});

describe('Monday: recomputing the previous week', () => {
  /** A chain from Thursday to Sunday, digested at Monday's run, which then recomputes the week. */
  function week(): { table: Table; outcomes: TickOutcome[] } {
    const events = [ev(1, ist(THU, 9)), ev(2, ist(THU, 10)), ev(3, ist(THU, 11)), ev(4, ist(SAT, 9)), ev(5, ist(SUN, 9))];
    const table: Table = { events, digests: [] };
    return { table, outcomes: run(table, jobAt(MON)) };
  }

  it('fixes the window when the digest ends, skips days before the chain, and finds every day ok', () => {
    const { table, outcomes } = week();
    const handover = outcomes.find((o) => o.digest?.row.dayIst === SUN);
    expect(parseCursor(handover?.cursor ?? '')).toEqual({ phase: 'verify', from: MON0, to: SUN, day: MON0, after: null, count: 0, sha: EMPTY_SHA });
    expect(verified(outcomes)).toEqual(table.digests.map((d) => ({ dayIst: d.dayIst, ok: true, chainSha256: d.chainSha256, stored: true })));
    expect(outcomes.at(-1)).toMatchObject({ cursor: START_CURSOR, done: true });
  });

  it('does not recompute on other days, nor before 00:15 on Monday', () => {
    const table: Table = { events: [ev(1, ist(THU, 9)), ev(2, ist(SAT, 9))], digests: [] };
    expect(verified(run(table, jobAt(SUN)))).toEqual([]);
    expect(verified(run(table, addMs(jobAt(MON), -1)))).toEqual([]);
  });

  it('finishes the fixed window even when it runs past midnight', () => {
    const { table } = week();
    const verify = JSON.stringify({ phase: 'verify', from: MON0, to: SUN, day: SAT, after: null, count: 0, sha: EMPTY_SHA });
    expect(verified(run(table, jobAt('2027-01-19' as IsoDate), 2, verify)).map((v) => [v.dayIst, v.ok])).toEqual([
      [SAT, true],
      [SUN, true],
    ]);
  });

  /** Runs Monday's recomputation alone over a chain already digested. */
  const recompute = (table: Table) => {
    const verify = JSON.stringify({ phase: 'verify', from: MON0, to: SUN, day: MON0, after: null, count: 0, sha: EMPTY_SHA });
    return verified(run(table, jobAt(MON), 2, verify));
  };
  const okByDay = (table: Table) => Object.fromEntries(recompute(table).map((v) => [v.dayIst, v.ok]));

  it('fails the day whose events changed, and reports the recomputed value to compare with the email', () => {
    const { table } = week();
    table.events[1] = ev(2, ist(THU, 10), '{"rows":1}');
    const results = recompute(table);
    expect(results.find((v) => v.dayIst === THU)).toMatchObject({ ok: false, chainSha256: chainLink(GENESIS_CHAIN, dayHash(table.events.slice(0, 3))) });
    expect(results.filter((v) => !v.ok).map((v) => v.dayIst)).toEqual([THU]);
  });

  it('fails a day that lost an event', () => {
    const { table } = week();
    table.events.splice(1, 1);
    expect(okByDay(table)).toEqual({ [THU]: false, '2027-01-15': true, [SAT]: true, [SUN]: true });
  });

  it('fails a hole in the chain and the day after it, and a first day not chained from the zero bytes', () => {
    const hole = week().table;
    hole.digests = hole.digests.filter((d) => d.dayIst !== '2027-01-15');
    expect(recompute(hole)).toContainEqual({ dayIst: '2027-01-15', ok: false, chainSha256: null, stored: false });
    expect(okByDay(hole)).toEqual({ [THU]: true, '2027-01-15': false, [SAT]: false, [SUN]: true });

    const unanchored = week().table;
    const [head, ...rest] = unanchored.digests;
    if (!head) throw new Error('no chain');
    unanchored.digests = [{ ...head, prevChainSha256: sha256Hex('x'), chainSha256: chainLink(sha256Hex('x'), dayHash(unanchored.events.slice(0, 3))) }, ...rest];
    expect(okByDay(unanchored)[THU]).toBe(false);
  });

  it('fails a day with an event it cannot read, and goes on with the week', () => {
    const { table } = week();
    table.events[3] = { ...ev(4, ist(SAT, 9)), details_json: 7 };
    expect(recompute(table).filter((v) => !v.ok)).toEqual([{ dayIst: SAT, ok: false, chainSha256: null, stored: true }]);
  });

  it('has nothing to recompute before the chain begins', () => {
    const verify = JSON.stringify({ phase: 'verify', from: MON0, to: SUN, day: MON0, after: null, count: 0, sha: EMPTY_SHA });
    expect(run({ events: [], digests: [] }, jobAt(MON), 2, verify)).toEqual([{ cursor: START_CURSOR, done: true }]);
  });
});

describe('digestRow', () => {
  it('reads a stored row and refuses one this job could not have written', () => {
    const raw = { day_ist: TUE, first_seq: 1, last_seq: 2, event_count: 2, prev_chain_sha256: GENESIS_CHAIN, chain_sha256: sha256Hex('') };
    expect(digestRow(raw)).toEqual({ dayIst: TUE, firstSeq: 1, lastSeq: 2, eventCount: 2, prevChainSha256: GENESIS_CHAIN, chainSha256: sha256Hex('') });
    for (const patch of [{ day_ist: '12/01/2027' }, { first_seq: -1 }, { event_count: 1.5 }, { chain_sha256: 'x' }, { prev_chain_sha256: null }]) {
      expect(reason(() => digestRow({ ...raw, ...patch }))).toBe('audit_digest_unreadable');
    }
  });
});
