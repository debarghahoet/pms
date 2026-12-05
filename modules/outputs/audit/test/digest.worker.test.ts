// JOB-19 on local D1 (08 §9.6, AZ-104): real pages, the guarded insert and the recompute update,
// committed as the §9.1 dispatcher commits a chunk: guard, writes, then the run's cursor, in one batch.
// Expected values are computed with WebCrypto over the rows as stored, independently of the job.
import { env } from 'cloudflare:test';
import { prepare, runBatch } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import { Budget, JOB_CHUNK_LIMITS, REQUEST_LIMITS } from '@pms/platform/quota';
import { addMs, type IsoDate, type IsoInstant, istStartUtc } from '@pms/platform/time';
import { beforeEach, describe, expect, it } from 'vitest';
import { CANONICAL_COLUMNS, canonicalLine, GENESIS_CHAIN } from '../engine/chain.ts';
import { fromHex, toHex } from '../engine/sha256.ts';
import { type AuditDigestChunk, auditDigestChunk, auditInsert } from '../index.ts';
import { resetAuditTestSchema } from './schema.ts';

const db = env.DB;
const CHUNK = 3;
// 2027-01-11 and 2027-01-18 are Mondays.
const TUE = '2027-01-12' as IsoDate;
const WED = '2027-01-13' as IsoDate;
const THU = '2027-01-14' as IsoDate;
const FRI = '2027-01-15' as IsoDate;
const SAT = '2027-01-16' as IsoDate;
const SUN = '2027-01-17' as IsoDate;
const MON = '2027-01-18' as IsoDate;

const ist = (day: IsoDate, h: number, m = 0): IsoInstant => addMs(istStartUtc(day), (h * 60 + m) * 60_000);
const jobAt = (day: IsoDate) => ist(day, 0, 15);

interface StoredDigest {
  readonly day_ist: string;
  readonly first_seq: number;
  readonly last_seq: number;
  readonly event_count: number;
  readonly prev_chain_sha256: string;
  readonly chain_sha256: string;
  readonly computed_at: string;
  readonly recomputed_at: string | null;
  readonly recompute_ok: number | null;
}

beforeEach(async () => {
  await resetAuditTestSchema(db);
});

/** Events in one batch, in this order, so their seq follows it. */
async function write(ats: readonly IsoInstant[], subjectPersonId?: string): Promise<void> {
  const audit = ats.map((at) =>
    auditInsert(
      db,
      {
        at,
        actor: { type: 'system' },
        context: { requestId: uuid() },
        action: 'cycle.open',
        resource: { type: 'cycle', ids: [uuid()] },
        ...(subjectPersonId ? { subjectPersonId } : {}),
      },
      { kind: 'none' },
    ),
  );
  await runBatch(db, { changes: [], audit, outbox: [] }, { budget: new Budget(REQUEST_LIMITS) });
}

async function events(): Promise<Record<string, unknown>[]> {
  return (await db.prepare('SELECT * FROM audit_event ORDER BY seq').all()).results;
}

async function digests(): Promise<StoredDigest[]> {
  return (await db.prepare('SELECT * FROM audit_digest ORDER BY day_ist').all<StoredDigest>()).results;
}

async function webSha(bytes: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

/** digest(d) = SHA-256(digest(d−1) ‖ SHA-256(the day's canonical lines)), all in WebCrypto. */
async function expectedChain(prev: string, rows: readonly Record<string, unknown>[]): Promise<string> {
  const day = fromHex(await webSha(new TextEncoder().encode(rows.map(canonicalLine).join(''))));
  const both = new Uint8Array(64);
  both.set(fromHex(prev));
  both.set(day, 32);
  return webSha(both);
}

async function newRun(): Promise<string> {
  const id = uuid();
  await prepare(db, "INSERT INTO job_run (id, state) VALUES (:id, 'pending')", { id }).run();
  return id;
}

/** One chunk for a run, not yet committed. */
async function chunkFor(run: string, now: IsoInstant, budget = new Budget(JOB_CHUNK_LIMITS)): Promise<AuditDigestChunk> {
  const row = await prepare(db, 'SELECT cursor_json FROM job_run WHERE id = :run', { run }).first<{ cursor_json: string }>();
  return auditDigestChunk(db, row?.cursor_json ?? '{}', now, budget, CHUNK);
}

/** The dispatcher's batch (§9.1): the chunk's guard and writes, then the run's cursor and state. */
async function commit(run: string, out: AuditDigestChunk): Promise<void> {
  const cursor = prepare(db, 'UPDATE job_run SET cursor_json = :cursor, state = :state WHERE id = :run', {
    cursor: out.cursor,
    state: out.done ? 'done' : 'pending',
    run,
  });
  await runBatch(db, { ...(out.guard ? { guard: out.guard } : {}), changes: [...out.writes, cursor], audit: [], outbox: [] }, { budget: new Budget(REQUEST_LIMITS) });
}

/** A new run at `now`, ticked until done; returns its chunks. */
async function runJob(now: IsoInstant): Promise<AuditDigestChunk[]> {
  const run = await newRun();
  const chunks: AuditDigestChunk[] = [];
  for (let i = 0; i < 100; i++) {
    const budget = new Budget(JOB_CHUNK_LIMITS);
    const out = await chunkFor(run, now, budget);
    expect(budget.usage().q).toBeLessThanOrEqual(2);
    await commit(run, out);
    chunks.push(out);
    if (out.done) return chunks;
  }
  throw new Error('the run did not finish');
}

describe('JOB-19 digest', () => {
  it('hashes every audit_event column', async () => {
    const { results } = await db.prepare("SELECT name FROM pragma_table_info('audit_event') ORDER BY cid").all<{ name: string }>();
    expect(results.map((c) => c.name)).toEqual([...CANONICAL_COLUMNS]);
  });

  it('builds each day over several ticks to the value WebCrypto gives for its stored rows at once', async () => {
    // Tuesday is two full pages, Wednesday exactly one.
    await write([...[9, 10, 11, 12, 13, 14].map((h) => ist(TUE, h)), ...[9, 10, 11].map((h) => ist(WED, h))]);
    const now = jobAt(THU);
    const chunks = await runJob(now);
    const rows = await events();
    const tue = await expectedChain(GENESIS_CHAIN, rows.slice(0, 6));
    const wed = await expectedChain(tue, rows.slice(6));
    expect(await digests()).toEqual([
      { day_ist: TUE, first_seq: 1, last_seq: 6, event_count: 6, prev_chain_sha256: GENESIS_CHAIN, chain_sha256: tue, computed_at: now, recomputed_at: null, recompute_ok: null },
      { day_ist: WED, first_seq: 7, last_seq: 9, event_count: 3, prev_chain_sha256: tue, chain_sha256: wed, computed_at: now, recomputed_at: null, recompute_ok: null },
    ]);
    expect(chunks.flatMap((c) => (c.digested ? [c.digested] : []))).toEqual([
      { dayIst: TUE, chainSha256: tue, eventCount: 6 },
      { dayIst: WED, chainSha256: wed, eventCount: 3 },
    ]);
    expect(chunks.filter((c) => c.writes.length === 0)).toHaveLength(chunks.length - 2);
    const done = await db.prepare('SELECT state, cursor_json FROM job_run').first();
    expect(done).toEqual({ state: 'done', cursor_json: '{}' });
  });

  it('waits until 00:15 IST, catches up a day a tick, gives empty days a row, and puts a late commit in the later day', async () => {
    // The third event was stamped before midnight but committed after the second.
    await write([ist(TUE, 23, 58), ist(WED, 0, 0), ist(TUE, 23, 59), ist(SAT, 9)]);
    await runJob(addMs(jobAt(WED), -1));
    expect(await digests()).toEqual([]);
    await runJob(jobAt(SUN));
    const stored = await digests();
    expect(stored.map((d) => [d.day_ist, d.first_seq, d.last_seq, d.event_count])).toEqual([
      [TUE, 1, 1, 1],
      [WED, 2, 3, 2],
      [THU, 4, 3, 0],
      [FRI, 4, 3, 0],
      [SAT, 4, 4, 1],
    ]);
    const rows = await events();
    expect(stored[1]?.chain_sha256).toBe(await expectedChain(stored[0]?.chain_sha256 ?? '', rows.slice(1, 3)));
    expect(stored[2]?.chain_sha256).toBe(await expectedChain(stored[1]?.chain_sha256 ?? '', []));
  });

  it.each([
    ['the chain’s first day', TUE, []],
    ['a later day', WED, [ist(TUE, 9)]],
  ] as const)('commits %s once: a second run holding the same day fails its batch, then moves on', async (_, day, before) => {
    await write([...before, ...[9, 10, 11, 12].map((h) => ist(day, h))]);
    if (before.length > 0) await runJob(jobAt(day));
    const [a, b] = [await newRun(), await newRun()];
    const now = ist(day, 24, 15);
    await commit(a, await chunkFor(a, now));
    await commit(b, await chunkFor(b, now));
    // Both finish the day from the same state; A commits first.
    const [outA, outB] = [await chunkFor(a, now), await chunkFor(b, now)];
    expect(outA.digested?.dayIst).toBe(day);
    expect(outB.digested).toEqual(outA.digested);
    await commit(a, outA);
    await expect(commit(b, outB)).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { guard: 'audit_chain_moved' } });
    expect(await prepare(db, 'SELECT state FROM job_run WHERE id = :b', { b }).first('state')).toBe('pending');
    const retry = await chunkFor(b, now);
    expect(retry).toEqual({ cursor: '{}', done: true, writes: [] });
    await commit(b, retry);
    expect((await digests()).map((d) => d.day_ist)).toEqual(before.length > 0 ? [TUE, WED] : [TUE]);
  });

  it('refuses a page size outside 1 to 500', async () => {
    for (const chunk of [0, 501, 1.5]) {
      await expect(auditDigestChunk(db, '{}', jobAt(WED), new Budget(JOB_CHUNK_LIMITS), chunk)).rejects.toMatchObject({ code: 'INTERNAL', reason: 'audit_digest_chunk' });
    }
  });
});

describe('JOB-19 Monday recomputation', () => {
  /** A chain from Thursday to Sunday; Saturday is larger than a page. */
  async function week(subjectPersonId?: string): Promise<void> {
    await write([ist(THU, 9), ist(THU, 10), ...[9, 10, 11, 12].map((h) => ist(SAT, h)), ist(SUN, 9)], subjectPersonId);
  }

  it('recomputes the previous week after digesting Sunday, and marks each day', async () => {
    await week();
    const now = jobAt(MON);
    const chunks = await runJob(now);
    const stored = await digests();
    expect(stored.map((d) => d.day_ist)).toEqual([THU, FRI, SAT, SUN]);
    expect(stored.every((d) => d.recompute_ok === 1 && d.recomputed_at === now)).toBe(true);
    expect(chunks.flatMap((c) => (c.verified ? [c.verified] : []))).toEqual(stored.map((d) => ({ dayIst: d.day_ist, ok: true, chainSha256: d.chain_sha256 })));
  });

  it('still verifies once person refs are deleted (AZ-105), and fails the day whose event was rewritten', async () => {
    const person = uuid();
    await db.batch([
      prepare(db, 'INSERT INTO person (id) VALUES (:person)', { person }),
      prepare(db, 'INSERT INTO person_ref (ref, person_id, created_at) VALUES (:ref, :person, :at)', { ref: uuid(), person, at: ist(WED, 9) }),
    ]);
    await week(person);
    expect((await events()).every((e) => typeof e.subject_person_ref === 'string')).toBe(true);
    await runJob(jobAt(SUN));
    // Anonymisation deletes the mapping; the events keep their refs, so the chain still verifies.
    await prepare(db, 'DELETE FROM person_ref WHERE person_id = :person', { person }).run();
    await runJob(jobAt(MON));
    expect((await digests()).map((d) => d.recompute_ok)).toEqual([1, 1, 1, 1]);

    // Someone with D1 rights drops the append-only trigger and rewrites Saturday's third event.
    await db.prepare('DROP TRIGGER trg_audit_event_no_update').run();
    await db.prepare(`UPDATE audit_event SET details_json = '{"rows":2}' WHERE seq = 5`).run();
    const chunks = await runJob(jobAt(MON));
    const stored = await digests();
    expect(stored.map((d) => [d.day_ist, d.recompute_ok])).toEqual([
      [THU, 1],
      [FRI, 1],
      [SAT, 0],
      [SUN, 1],
    ]);
    const saturday = chunks.find((c) => c.verified?.dayIst === SAT)?.verified;
    const rows = await events();
    expect(saturday).toEqual({ dayIst: SAT, ok: false, chainSha256: await expectedChain(stored[1]?.chain_sha256 ?? '', rows.slice(2, 6)) });
    expect(saturday?.chainSha256).not.toBe(stored[2]?.chain_sha256);
  });
});
