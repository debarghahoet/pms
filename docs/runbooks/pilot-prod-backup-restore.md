# Pilot production: backups and restore

Covers the pilot's production database `pms-pilot-prod` (site `hoet-pms-pilot.pages.dev`, Worker `pms-pilot-prod`). The full
product's `pms-prod` has its own job (`d1-backup.yml`) and is not covered here.

## What protects the data
| Layer | Where | Kept | Restores |
|---|---|---|---|
| Nightly export | GitHub workflow `d1-backup-pilot` (on main, 03:00 IST); age-encrypted artifact | 14 days | Into a scratch database, so you can copy back only what was damaged |
| D1 Time Travel | Cloudflare | 30 days (Workers Paid) | The whole database, in place, to a minute or a bookmark: everything after that point is lost |
| Bookmark before a risky change | This runbook | — | A known-good point for Time Travel |

## The two keys (both must be held off the laptop by two custodians)
- **`BACKUP_AGE_KEY`**: the age private key that decrypts the nightly exports. Its public half is the repository variable
  `PILOT_BACKUP_AGE_RECIPIENT`.
- **`CONTENT_KEK_V1`**: the key that unlocks everything people write (KPI descriptions, notes, rating comments, self feedback). It is
  a Worker secret and cannot be read back from Cloudflare. **Without it, a restored database has every written text unreadable.**
  Never overwrite it with `wrangler secret put`: rotation adds a new key and re-wraps (see `KEK_CURRENT`).

Both live in `pms-progress/.pilot-prod-secrets/` on the build laptop and in the company password manager with two named custodians.
Nobody pastes either key into chat, a ticket or a file in this repository.

## Who decides
Only the owner, or someone the owner names, orders a restore. Write down who ordered it, when and why in the log below.

## Before a risky change (first import, bulk moves, a migration)
```sh
npx wrangler d1 time-travel info pms-pilot-prod --config apps/pms-web/wrangler.pilot-prod.toml   # prints the current bookmark
```
Write the bookmark and the time into the log below.

## Restore the whole database (Time Travel, in place)
Only when everything since the point can be lost (for example, a bad import noticed within minutes).
```sh
npx wrangler d1 time-travel restore pms-pilot-prod --bookmark=<bookmark> --config apps/pms-web/wrangler.pilot-prod.toml
```
Cloudflare prints an undo bookmark: write it down. Then check the site's health and sign in as an HR admin.

## Restore part of it (from a nightly export)
1. `gh run list --workflow d1-backup-pilot.yml` → pick the run; `gh run download <run-id> --dir <scratch folder>`.
2. Decrypt in the scratch folder: `age --decrypt --identity <path to BACKUP_AGE_KEY> --output restore.sql <file>.sql.age`.
3. Create a scratch database, load it, and compare:
   `npx wrangler d1 create pms-pilot-restore-<date>`, then `npx wrangler d1 execute pms-pilot-restore-<date> --remote --file restore.sql`
   (with a temporary config that binds the scratch database, never the production config).
4. Copy back only the damaged rows into production with reviewed SQL. Sealed text columns (`*_ct`) copy as they are; the Worker's key
   still opens them.
5. Delete the scratch database and shred `restore.sql`.

## Drill log
| Date | Who | What | Result |
|---|---|---|---|
