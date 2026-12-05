# WI-LL-01 spike results (5 Dec 2026)

Run against **remote staging D1** (`pms-staging`, APAC location hint, D61) through the real Worker binding (`wrangler dev` with `remote = true`), using `tools/spike/`. Spike tables were dropped afterwards and the scratch database deleted.

| # | Assumption (08 §1.2) | Result | Evidence |
|---|---|---|---|
| U1 | A trigger's `RAISE(ABORT,'stale')` inside `batch()` aborts the whole batch; the message contains `stale` | **Holds** | `D1_ERROR: stale: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)`; the first statement of the batch was rolled back |
| U2 | `ON CONFLICT (cols) WHERE <partial predicate>` works with `DO NOTHING` and `DO UPDATE` | **Holds** | Duplicate ignored (`changes` 1 then 0); upsert updated in place. A plain duplicate insert reports `UNIQUE constraint failed: <table>.dedupe_key`, matching 08 §2.4's IDEMPOTENT_REPLAY mapping |
| U3 | A CHECK failure on the guard table names `guard_failed` | **Holds** | `D1_ERROR: CHECK constraint failed: guard_failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK)`; the batch was rolled back |
| U4 | `CHECK (date(x) IS x)` and the timestamp `LIKE` pattern are accepted in `CREATE TABLE` | **Holds** | Accepted remotely; they reject `2026-12-05 10:00` and `2026-02-30`, and accept `2026-02-28` |
| U5 | An ignored `INSERT … DO NOTHING` counts no rows written | **Holds** | `rows_written` 0 when ignored |
| U8 | Triggers and partial indexes survive `wrangler d1 export` and a re-import | **Holds** | All 9 schema objects identical after re-import; the restored append-only trigger still blocked a delete |
| U10 | `WITHOUT ROWID` tables export in primary-key order | **Holds** | Inserted `m, c, x, a`; exported `a, c, m, x` |
| D61 | An append-only trigger blocks deletes | **Holds** | `D1_ERROR: append_only: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)` |

**Budget finding (for 08 §15.4).** A successful insert into a table with a primary key and one partial unique index reported `rows_written` **3**, not 1: index entries count as rows written. Write budgets should count one row per index touched.

**Error text format.** D1 prefixes messages with `D1_ERROR: ` and appends `: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_<KIND>)`. Error mapping should match on the inner text, not the whole string.

**Still open.**
- U6 (idle Cron runs counted as requests) and U7 (export reads counted as rows read) need a day of analytics from a deployed `pms-jobs` on staging.
- U9 (limit-exhaustion messages) needs a throwaway account.
- U11 (`auth_time` and `amr` from Google) needs the staging OAuth client.
