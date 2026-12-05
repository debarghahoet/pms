// WI-LL-01 spike (08 §14.2): exercises U1–U5 and U10's data through the real D1 binding.
// Run with `wrangler dev --config tools/spike/wrangler.toml`; the binding is remote (staging).
interface Env { DB: D1Database }
type Result = { id: string; pass: boolean; observed: unknown };

const TS = '2026-12-05T10:00:00.000Z';
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function run(db: D1Database): Promise<Result[]> {
  const out: Result[] = [];
  await db.batch([
    db.prepare('DELETE FROM spike_item'),
    db.prepare('DELETE FROM spike_response'),
    db.prepare('DELETE FROM spike_wr'),
    db.prepare("INSERT INTO spike_item (id, body, version, created_at) VALUES ('a', 'x', 1, ?)").bind(TS),
  ]);

  // U1: a trigger's RAISE(ABORT,'stale') inside batch() aborts the whole batch, message contains 'stale'
  let u1err = '';
  try {
    await db.batch([
      db.prepare("UPDATE spike_item SET body = 'y', version = 2 WHERE id = 'a'"),
      db.prepare("UPDATE spike_item SET body = 'z', version = 5 WHERE id = 'a'"),
    ]);
  } catch (e) { u1err = msg(e); }
  const u1row = await db.prepare("SELECT body, version FROM spike_item WHERE id = 'a'").first();
  out.push({ id: 'U1', pass: /stale/.test(u1err) && u1row?.body === 'x' && u1row?.version === 1, observed: { error: u1err, row: u1row } });

  // U2: ON CONFLICT against partial unique indexes (DO NOTHING and DO UPDATE)
  const ins = "INSERT INTO spike_audit (id, dedupe_key, action) VALUES (?, ?, 'test') ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING";
  const key = `k-${crypto.randomUUID()}`;
  const first = await db.prepare(ins).bind(crypto.randomUUID(), key).run();
  const second = await db.prepare(ins).bind(crypto.randomUUID(), key).run();
  const dupCount = await db.prepare('SELECT COUNT(*) AS n FROM spike_audit WHERE dedupe_key = ?').bind(key).first('n');
  const up = "INSERT INTO spike_response (id, handle, answer) VALUES (?, 'h1', ?) ON CONFLICT (handle) WHERE withdrawn = 0 DO UPDATE SET answer = excluded.answer";
  await db.prepare(up).bind(crypto.randomUUID(), 'first').run();
  await db.prepare(up).bind(crypto.randomUUID(), 'second').run();
  const resp = await db.prepare("SELECT COUNT(*) AS n, MAX(answer) AS answer FROM spike_response WHERE handle = 'h1'").first();
  let plainDupErr = '';
  try { await db.prepare("INSERT INTO spike_audit (id, dedupe_key, action) VALUES (?, ?, 'test')").bind(crypto.randomUUID(), key).run(); } catch (e) { plainDupErr = msg(e); }
  out.push({ id: 'U2', pass: dupCount === 1 && resp?.n === 1 && resp?.answer === 'second', observed: { dupCount, response: resp, plainDuplicateError: plainDupErr, firstChanges: first.meta.changes, secondChanges: second.meta.changes } });

  // U3: a CHECK failure on the guard table names the constraint guard_failed, and aborts the batch
  let u3err = '';
  try {
    await db.batch([
      db.prepare("INSERT INTO spike_batch_guard (code) SELECT 'ROW_MISSING' WHERE NOT EXISTS (SELECT 1 FROM spike_item WHERE id = 'missing')"),
      db.prepare("UPDATE spike_item SET body = 'guarded', version = 2 WHERE id = 'a'"),
    ]);
  } catch (e) { u3err = msg(e); }
  const u3row = await db.prepare("SELECT body FROM spike_item WHERE id = 'a'").first('body');
  out.push({ id: 'U3', pass: /guard_failed/.test(u3err) && u3row === 'x', observed: { error: u3err, bodyAfter: u3row } });

  // U4 (behaviour): the CHECKs reject a malformed timestamp and an impossible date
  const u4: Record<string, string> = {};
  for (const [label, sql] of [
    ['badTimestamp', "INSERT INTO spike_item (id, body, created_at) VALUES ('b', 'x', '2026-12-05 10:00')"],
    ['impossibleDate', `INSERT INTO spike_item (id, body, created_at, due_on) VALUES ('c', 'x', '${TS}', '2026-02-30')`],
  ] as const) {
    try { await db.prepare(sql).run(); u4[label] = 'accepted'; } catch (e) { u4[label] = msg(e); }
  }
  const okDate = await db.prepare(`INSERT INTO spike_item (id, body, created_at, due_on) VALUES ('d', 'x', '${TS}', '2026-02-28')`).run();
  out.push({ id: 'U4', pass: u4.badTimestamp !== 'accepted' && u4.impossibleDate !== 'accepted' && okDate.success, observed: u4 });

  // U5: rows_written for an ignored INSERT … DO NOTHING
  out.push({ id: 'U5', pass: true, observed: { firstInsertRowsWritten: first.meta.rows_written, ignoredInsertRowsWritten: second.meta.rows_written } });

  // Append-only trigger (D61)
  let delErr = '';
  try { await db.prepare('DELETE FROM spike_audit WHERE dedupe_key = ?').bind(key).run(); } catch (e) { delErr = msg(e); }
  out.push({ id: 'D61-append-only', pass: /append_only/.test(delErr), observed: { error: delErr } });

  // U10 data: WITHOUT ROWID rows inserted out of key order (inspected in the export)
  await db.batch(['m', 'c', 'x', 'a'].map((id, n) => db.prepare('INSERT INTO spike_wr (id, n) VALUES (?, ?)').bind(id, n)));
  return out;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname !== '/run') return new Response('not found', { status: 404 });
    try {
      return Response.json(await run(env.DB));
    } catch (e) {
      return Response.json({ fatal: msg(e) }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
