# Restore drill

**When:** every quarter, and before G4 (NFR-08).
**Sources:** D69; 07 §9.8, §11.7; 08 §13.4, §13.5.
**Proves:** the daily encrypted export (`d1-backup.yml`) can be restored. Also measures how long a full restore takes, which is the RTO evidence.

## Rules

1. **Production data stays in the production account.** The scratch database is created there. It never goes to staging, a laptop, a ticket, a chat or an AI tool (AR-18, AZ-88, 06 TM-28).
2. **Remote writes come only from an approved GitHub environment** (08 §13.4, D70). The import and the scratch database are such writes.
3. **No production credentials on laptops** (07 §11.7).
4. **The age private key stays offline** with its two custodians (07 §11.7). It is never committed and never left in GitHub.
5. **Record roles, counts, times and pass or fail only.** Never record names or data.

## Open before the first drill

These rules leave no path to run the drill yet. A remote write has to come from an approved GitHub environment (rule 2), but decrypting needs the offline key (rule 4), and no workflow exists for that.

- **Proposal for the build lead:** a manual `restore-drill.yml` in a `restore` environment that needs a second person's approval. A custodian adds the age identity as a secret in that environment just before the run and deletes it straight after.
- **Until this is decided, the drill does not run.** The steps below are what the drill must do, whichever way it runs.

## Part A: restore an export into a scratch database (production account)

1. **Choose the export.** Take the latest `pms-prod-<UTC timestamp>.sql.age` in the backup Shared Drive folder. It should be yesterday's. Note its timestamp. If the newest copy is more than 26 hours old, stop: the backup itself is failing. Fix that first.
2. **Start the clock.**
3. **Create the scratch database:** `wrangler d1 create pms-restore-drill-<yyyymmdd>`, in the production account.
4. **Decrypt the export** with the age identity, on the ephemeral runner only: `age --decrypt --identity <identity file> --output <plain.sql> <export.sql.age>`.
5. **Import it:** `wrangler d1 execute pms-restore-drill-<yyyymmdd> --remote --file <plain.sql> --yes`.
   - Each statement must be at most 100 KB (07 §9.8).
   - If a statement fails, record it as a finding: the backup is not restorable as it stands.
6. **Check the restored database.**
   - **Row counts:** for every table, the number of rows in the scratch database equals the number of `INSERT` statements for that table in the export.
   - **Schema:** the scratch database's `sqlite_schema` matches `db/expected-schema.json`, as JOB-10 `integrity-check` compares it (08 §13.1). The file arrives with WI-LL-05.
   - **JOB-10's data checks:** run them as read-only SQL against the scratch database. The queries arrive with WI-LL-16.
   - **SQLite's own checks:** `PRAGMA quick_check` and `PRAGMA foreign_key_check` both return no problems. That D1 accepts both is *unverified*.
7. **Stop the clock.** The time from step 2 to here is the RTO evidence.
8. **Delete the scratch database:** `wrangler d1 delete pms-restore-drill-<yyyymmdd>`. Then confirm it no longer appears in `wrangler d1 list`.
9. **Clean up.** Shred the plaintext with `shred -u <plain.sql>`. The custodian deletes the age identity from wherever the run read it.
10. **Record the result** in the table below.

## Part B: Time Travel drill (staging account)

Staging holds synthetic data only, so this part never touches production (07 §9.8). It is a restore, so it runs the same way as Part A (rule 2).

1. Run `wrangler d1 time-travel info DB --env staging --config apps/pms-web/wrangler.toml --json` and note the bookmark. This is B0.
2. Note the row count of one synthetic table.
3. Wait at least one minute. Then make a known synthetic change through the staging app.
4. Restore to B0: `wrangler d1 time-travel restore DB --env staging --config apps/pms-web/wrangler.toml --bookmark <B0> --json`. Note the undo bookmark it returns.
5. Check that the change is gone and that the row count matches step 2.
6. Undo the restore with the same command and `--bookmark <undo bookmark>`. Check that the change is back.
7. Record the result.

## If this is a real restore

08 §13.5 has the order. Within 7 days, use Time Travel to a timestamp or a bookmark: a production deploy records one in its summary.

If Time Travel can't help, follow Part A steps 1 to 6, with these differences:
- **Database:** create a new database instead of the scratch one, and skip the clean-up of the database.
- **Pointing the app at it:** change `database_id` in both `wrangler.toml` files through a reviewed pull request, then release through `deploy-prod.yml`.

## Drill record

| Date | Export used (UTC timestamp) | Import | Row counts | Schema | JOB-10 checks | PRAGMA checks | Time to restore | Time Travel drill | Follow-ups |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |
