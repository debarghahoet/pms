// The pilot's notification email (P12; builder D): the outbox on the existing `notification` table, in a safe mode.
// - `queueEmailFor(db, item, now)`, called by `notify` for a new item of a kind that emails, writes ONE statement: the outbox row, its
//   status worked out in SQL. A person's reminders (#1 to #4) of one IST day share one row (`pilot-reminders:<person>:<date>`, the items
//   appended to its params while it is still pending); a self feedback request has a row of its own (`pilot-sf-asked:<requestId>`).
//   Status at queue time: `suppressed` when email is paused or the person is not active; else `pending`. The queue has no environment, so
//   the staging allowlist is applied by the flush. So is the rule that nothing goes to an address off the company domains.
// - `flushOutbox(env, now)`, called by every scheduled run and by API-411, leases the due pending rows, and sends them over SMTP
//   (`smtpConfigFrom`, never the older mail API) or CAPTURES them: with no SMTP configuration, or unless the deploy has switched sending
//   on (`MAIL_SEND` is "on"), nothing is ever sent. A failed send waits longer each time; the fifth failure is `dead`.
//   Events (PLT-02) are leased before reminders, and the flush takes batch after batch until the queue is empty or the run's budget (time,
//   D1 queries, SMTP connections) is used. A row is checked again just before it goes: an item that has been settled since (answered,
//   withdrawn, rated, written, past its deadline) is `suppressed`, never mailed.
//   The lease is the run's token: it outlasts the run's worst case (every row of the batch taking the longest a send can), a row is sent
//   only while its lease is still this run's, and the row is finished only where it still is; a row another run has taken is left to it.
// - `emailModeOf(env)` is the one place that decides send / allowlist / capture, for the flush and for API-409.
// The `notification` table is shared with the full product: every query here names the pilot's template keys.
import { type PilotEmailMode, PILOT_NOTIFICATION_KINDS } from '@pms/contracts/api';
import { log } from '@pms/platform/log';
import { Budget, type Limits } from '@pms/platform/quota';
import { addMs, type IsoInstant, istDate } from '@pms/platform/time';
import { activePerson, hasCompanyAddress, type MailMessage, type MailResult, prepare, SMTP_WORST_CASE_MS, smtpConfigFrom, smtpMailSender } from '@pms/workspace';
import { uuid } from '@pms/platform/ids';
import { type PilotEmail, type PilotReminderEntry, PilotReminderParams, reminderEmail, selfFeedbackEmail } from './emailTemplate.ts';
import type { NotifyItem, PilotNotifyEnv } from './item.ts';

/** The outbox's template keys for the pilot's emails: a day's reminders, and a self feedback request. */
export const PILOT_TEMPLATE = { reminders: 'PLT-01', selfFeedback: 'PLT-02' } as const;
/** The same, as an SQL list: every query on the outbox names them, because the table is shared. */
export const PILOT_TEMPLATES_SQL = `('${PILOT_TEMPLATE.reminders}','${PILOT_TEMPLATE.selfFeedback}')`;

/** How many rows one flush takes (each send is a socket, of up to SMTP_WORST_CASE_MS, and a subrequest). */
export const FLUSH_BATCH = 20;
/** Time on top of the sends for the flush's own reads and writes, and a late start. */
const LEASE_MARGIN_MS = 2 * 60_000;
/**
 * A leased row is left alone this long, so a flush that stops half way is picked up again. It outlasts the worst batch (every row taking
 * the longest a send can), so no second run (the next cron, or API-411) re-leases a row while the first may still be sending it.
 */
export const LEASE_MS = FLUSH_BATCH * SMTP_WORST_CASE_MS + LEASE_MARGIN_MS;
/** The waits after the first, second, third and fourth failed send; the fifth failure is final. */
const RETRY_WAITS_MS = [5, 15, 60, 240].map((minutes) => minutes * 60_000);
export const MAX_ATTEMPTS = RETRY_WAITS_MS.length + 1;
/**
 * One run's budget for the flush (D4): it leases batch after batch until the queue is empty or one of these is used. Sized for a company
 * of some hundreds on a reminder morning (one digest each), inside the paid Workers limits (1000 D1 queries, 1000 subrequests; a cron
 * run may last up to 15 minutes), and short of the next run so two runs seldom overlap.
 */
export const FLUSH_RUN_MS = 5 * 60_000;
export const FLUSH_LIMITS: Limits = { queries: 400, subrequests: 100 };
/** The most D1 queries one batch can make: the lease, the pause switch, and per row the person, the open check, the lease check and the write. */
const BATCH_QUERIES = 2 + 4 * FLUSH_BATCH;

const present = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && !value.startsWith('<');

/**
 * What the site does with email, from its bindings: `send` (SMTP set, production), `allowlist` (SMTP set, staging) or `capture`.
 * Sending is opt-in from the deploy: unless the var `MAIL_SEND` is exactly "on" (the deploy workflow passes it with `--var`; no wrangler
 * file sets it), every email is captured, so a local run with SMTP secrets in it (it takes ENVIRONMENT = "staging" from the pilot's
 * config) never sends.
 */
export function emailModeOf(env: Readonly<Record<string, unknown>>): PilotEmailMode {
  if (smtpConfigFrom(env) === null) return 'capture';
  if (env['MAIL_SEND'] !== 'on') return 'capture';
  if (env['ENVIRONMENT'] === 'production') return 'send';
  if (env['ENVIRONMENT'] === 'staging') return 'allowlist';
  return 'capture';
}

/** The addresses staging may email: `MAIL_ALLOWLIST`, a comma list, lower case. Empty (or unset, or a placeholder) sends to nobody. */
export function allowlistOf(env: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  const list = env['MAIL_ALLOWLIST'];
  if (!present(list)) return new Set();
  return new Set(
    list
      .split(',')
      .map((address) => address.trim().toLowerCase())
      .filter((address) => address !== ''),
  );
}

/** Whether an admin has paused the pilot's email (`pilot_setting` `email_paused`; no row is not paused). */
export async function isEmailPaused(db: D1Database): Promise<boolean> {
  const row = await prepare(db, `SELECT value_json FROM pilot_setting WHERE key = 'email_paused'`).first<{ value_json: string }>();
  return row?.value_json === 'true';
}

const PAUSED_SQL = `COALESCE((SELECT value_json FROM pilot_setting WHERE key = 'email_paused'), 'false') = 'true'`;

/** The outbox row's columns, with its status worked out from the pause switch and the person: one statement, never a read first. */
const INSERT_HEAD = `INSERT INTO notification (id, natural_key, template_key, kind, recipient_person_id, subject_person_id, params_json, status, attempts, next_attempt_at, created_at)
     SELECT :id, :key, :template, :kind, p.id, p.id, :params,
            CASE WHEN ${PAUSED_SQL} OR NOT (${activePerson('p')}) THEN 'suppressed' ELSE 'pending' END, 0, :now, :now
       FROM person p WHERE p.id = :person`;

/** Queues the email for a new item; nothing for a kind that does not email. */
export async function queueEmailFor(db: D1Database, item: NotifyItem, now: IsoInstant): Promise<void> {
  await emailStmtFor(db, item, now)?.run();
}

/**
 * The one statement `queueEmailFor` runs, for a caller that sends it in a batch with the item's own write (notify.ts: an item and its email
 * are made together or not at all). With `ifItemWritten`, it queues nothing unless the item is open and was written at `now` in the same
 * batch (made, or reopened), so an item INSERT that met its dedupe key queues no second email. Null for a kind that does not email.
 */
export function emailStmtFor(db: D1Database, item: NotifyItem, now: IsoInstant, options: { readonly ifItemWritten?: boolean } = {}): D1PreparedStatement | null {
  if (!PILOT_NOTIFICATION_KINDS[item.kind].email) return null;
  const guard = options.ifItemWritten === true ? ' AND EXISTS (SELECT 1 FROM pilot_notification WHERE id = :item AND done_at IS NULL AND updated_at = :now)' : '';
  const common = { id: uuid(), person: item.personId, now, ...(guard === '' ? {} : { item: item.id }) };
  if (PILOT_NOTIFICATION_KINDS[item.kind].reminder) {
    const date = istDate(now);
    const entry = {
      key: item.dedupeKey, // so the flush can tell whether this reminder is still open when the email goes
      kind: item.kind,
      count: item.params.count ?? 0,
      ...(item.params.periodId === undefined ? {} : { periodId: item.params.periodId }),
      ...(item.params.month === undefined ? {} : { month: item.params.month }),
      ...(item.dueOn === null ? {} : { dueOn: item.dueOn }),
    };
    // The day's one email: a second reminder joins it while it waits. Once a flush has leased it (even a lease that has run out: that
    // flush may have read it and still be sending), or it is sent, captured or suppressed, it stays as it was.
    return prepare(
      db,
      `${INSERT_HEAD}${guard}
     ON CONFLICT (natural_key) DO UPDATE SET params_json = json_insert(notification.params_json, '$.items[#]', json(:entry))
       WHERE notification.status = 'pending' AND notification.lease_until IS NULL`,
      {
        ...common,
        key: `pilot-reminders:${item.personId}:${date}`,
        template: PILOT_TEMPLATE.reminders,
        kind: 'digest',
        params: JSON.stringify({ date, items: [entry] }),
        entry: JSON.stringify(entry),
      },
    );
  }
  const request = item.dedupeKey.replace(/^sf_asked:/, '');
  return prepare(db, `${INSERT_HEAD}${guard}\n     ON CONFLICT (natural_key) DO NOTHING`, {
    ...common,
    key: `pilot-sf-asked:${request}`,
    template: PILOT_TEMPLATE.selfFeedback,
    kind: 'event',
    params: '{}',
  });
}

/** Parts of the flush a test replaces: the one send. */
export interface FlushDeps {
  readonly deliver?: (message: MailMessage) => Promise<MailResult>;
  /** The clock the run's time budget reads, in milliseconds (default `Date.now`). */
  readonly clock?: () => number;
}

interface DueRow {
  readonly id: string;
  readonly natural_key: string;
  readonly template_key: string;
  readonly recipient_person_id: string;
  readonly params_json: string;
  readonly attempts: number;
}

type Outcome =
  | { readonly status: 'sent' | 'captured' | 'suppressed' | 'dead'; readonly code?: string }
  | { readonly status: 'retry'; readonly code: string }
  /** Another run has taken the row's lease: this run leaves the row alone. */
  | { readonly status: 'lost' };

/** What a row says, from its template and params: a self feedback request (by its request id), or a day's reminders; null when unreadable. */
type Content = { readonly template: 'PLT-02'; readonly dedupeKey: string } | { readonly template: 'PLT-01'; readonly items: readonly PilotReminderEntry[] };

function contentOf(row: DueRow): Content | null {
  if (row.template_key === PILOT_TEMPLATE.selfFeedback) {
    const request = /^pilot-sf-asked:(.+)$/.exec(row.natural_key)?.[1];
    return request === undefined ? null : { template: 'PLT-02', dedupeKey: `sf_asked:${request}` };
  }
  if (row.template_key === PILOT_TEMPLATE.reminders) {
    const parsed = PilotReminderParams.safeParse(JSON.parse(row.params_json));
    return parsed.success ? { template: 'PLT-01', items: parsed.data.items } : null;
  }
  return null;
}

/**
 * The inbox items (by dedupe key) that are still open on `today`: not done, and not past their deadline. A settled item changes only
 * `pilot_notification`, never the outbox row waiting behind it, so the flush asks again just before it sends.
 */
async function openKeysOf(db: D1Database, keys: readonly string[], today: string): Promise<ReadonlySet<string>> {
  if (keys.length === 0) return new Set();
  const found = await prepare(
    db,
    `SELECT dedupe_key FROM pilot_notification
      WHERE dedupe_key IN (SELECT value FROM json_each(:keys)) AND done_at IS NULL AND (due_on IS NULL OR due_on >= :today)`,
    { keys: JSON.stringify(keys), today },
  ).all<{ dedupe_key: string }>();
  return new Set(found.results.map((r) => r.dedupe_key));
}

/** The message to send now, or null when nothing it asks about is open any more. */
async function messageOf(db: D1Database, content: Content, today: string, appOrigin: string): Promise<PilotEmail | null> {
  if (content.template === 'PLT-02') return (await openKeysOf(db, [content.dedupeKey], today)).size === 0 ? null : selfFeedbackEmail(appOrigin);
  // An entry without a key was queued before keys were kept: it cannot be checked, so it stays.
  const open = await openKeysOf(db, content.items.flatMap((entry) => (entry.key === undefined ? [] : [entry.key])), today);
  const items = content.items.filter((entry) => entry.key === undefined || open.has(entry.key));
  return items.length === 0 ? null : reminderEmail(items, appOrigin);
}

/** The code a failed send leaves on its row: the step and the reply code only, never what the server said or an address. */
const failureCode = (result: Extract<MailResult, { ok: false }>): string => `smtp_${result.step.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}${result.code === null ? '' : `_${result.code}`}`;

/**
 * Sends or captures the pilot's due email; how many rows it finished (sent, captured, suppressed or given up; one waiting for a retry, or
 * one whose lease another run took, is not finished). Rows are leased first, so two runs at once never send the same one twice: the lease
 * outlasts the batch, a row is sent only while the lease is still this run's, and it is finished only where it still is.
 * Each batch leases events (PLT-02) before reminders, so a request for self feedback goes out on the next run however many reminders are
 * waiting; batches follow one another until the queue is empty or the run's budget (FLUSH_RUN_MS, FLUSH_LIMITS) is used.
 */
export async function flushOutbox(env: PilotNotifyEnv, now: IsoInstant, deps: FlushDeps = {}): Promise<number> {
  const db = env.DB;
  const clock = deps.clock ?? Date.now;
  const started = clock();
  const mode = emailModeOf(env);
  const allowed = allowlistOf(env);
  const config = smtpConfigFrom(env);
  const today = istDate(now);
  const appOrigin = present(env['APP_ORIGIN']) ? env['APP_ORIGIN'].replace(/\/+$/, '') : '';
  const budget = new Budget(FLUSH_LIMITS);
  const sender = config === null ? null : smtpMailSender(config, budget);
  const deliver =
    deps.deliver ??
    (sender === null
      ? null
      : (sender.deliver ?? (async (message: MailMessage): Promise<MailResult> => ((await sender.send(message)) ? { ok: true } : { ok: false, step: 'send', code: null }))));

  const done = { sent: 0, captured: 0, suppressed: 0, dead: 0, retry: 0, lost: 0 };
  let queries = 0;
  /** Another run holds the row now: it is left to that run, and not counted as this run's. */
  const lost = (row: DueRow): void => {
    done.lost += 1;
    log.warn('pilot.notify.lease_lost', { id: row.id });
  };

  for (let batch = 0; ; batch += 1) {
    const elapsed = batch === 0 ? 0 : clock() - started;
    // The lease is counted from when this batch took it, not from the run's start: a late batch's rows are held as long as an early one's.
    const lease = addMs(now, elapsed + LEASE_MS);
    queries += 1;
    const leased = await prepare(
      db,
      `UPDATE notification SET lease_until = :lease
        WHERE id IN (SELECT id FROM notification
                      WHERE status = 'pending' AND template_key IN ${PILOT_TEMPLATES_SQL} AND next_attempt_at <= :now
                        AND (lease_until IS NULL OR lease_until <= :now)
                      ORDER BY (template_key = '${PILOT_TEMPLATE.selfFeedback}') DESC, next_attempt_at, id LIMIT ${FLUSH_BATCH})
        RETURNING id, natural_key, template_key, recipient_person_id, params_json, attempts`,
      { lease, now },
    ).all<DueRow>();
    // RETURNING does not keep the subquery's order: events go first within the batch too.
    const rows = [...leased.results].sort((a, b) => Number(b.template_key === PILOT_TEMPLATE.selfFeedback) - Number(a.template_key === PILOT_TEMPLATE.selfFeedback));
    if (rows.length === 0) break;
    queries += 1;
    const paused = await isEmailPaused(db);
    for (const row of rows) {
      queries += 4;
      const outcome = await decide(row, lease, paused);
      if (outcome.status === 'lost') {
        lost(row);
        continue;
      }
      const attempts = row.attempts + (outcome.status === 'sent' || outcome.status === 'retry' || outcome.status === 'dead' ? 1 : 0);
      const written = await prepare(
        db,
        `UPDATE notification SET status = :status, attempts = :attempts, lease_until = NULL, last_error_code = :code,
                sent_at = CASE WHEN :status = 'sent' THEN :now ELSE sent_at END, next_attempt_at = :next
          WHERE id = :id AND lease_until = :lease`,
        {
          id: row.id,
          lease,
          status: outcome.status === 'retry' ? 'pending' : outcome.status,
          attempts,
          code: outcome.code ?? null,
          now,
          next: outcome.status === 'retry' ? addMs(now, RETRY_WAITS_MS[attempts - 1] ?? RETRY_WAITS_MS[RETRY_WAITS_MS.length - 1] ?? 0) : now,
        },
      ).run();
      if ((written.meta.changes ?? 0) === 0) lost(row);
      else done[outcome.status] += 1;
    }
    // Stop when the queue is drained, or when another full batch could go over what the run may use.
    if (rows.length < FLUSH_BATCH) break;
    if (clock() - started >= FLUSH_RUN_MS) break;
    if (queries + BATCH_QUERIES > FLUSH_LIMITS.queries || budget.left().subrequests < FLUSH_BATCH) break;
  }
  log.info('pilot.notify.email_flushed', { ...done });
  return done.sent + done.captured + done.suppressed + done.dead;

  async function decide(row: DueRow, lease: IsoInstant, paused: boolean): Promise<Outcome> {
    const content = contentOf(row);
    if (content === null) return { status: 'dead', code: 'params_unreadable' };
    if (paused) return { status: 'suppressed' }; // a pause stops mail that was queued before it, too
    // What the email asks about may have been settled since it was queued (a request answered or withdrawn, KPIs rated or written).
    const message = await messageOf(db, content, today, appOrigin);
    if (message === null) return { status: 'suppressed', code: 'no_longer_open' };
    const person = await prepare(db, `SELECT p.work_email AS address, (${activePerson('p')}) AS active FROM person p WHERE p.id = :id`, { id: row.recipient_person_id }).first<{
      address: string;
      active: number;
    }>();
    if (person === null || person.active !== 1) return { status: 'suppressed' };
    // No mail to a personal address: they still have the item in the app.
    if (!hasCompanyAddress(env, person.address)) return { status: 'suppressed', code: 'no_company_address' };
    if (mode === 'capture' || deliver === null) return { status: 'captured' };
    if (mode === 'allowlist' && !allowed.has(person.address.toLowerCase())) return { status: 'suppressed' };
    // The one step that cannot be undone: only while the row is still this run's.
    const ours = await prepare(db, `SELECT 1 AS ours FROM notification WHERE id = :id AND status = 'pending' AND lease_until = :lease`, { id: row.id, lease }).first<{
      ours: number;
    }>();
    if (ours === null) return { status: 'lost' };
    const result = await deliver({ to: person.address, subject: message.subject, text: message.text, html: message.html, date: now });
    if (result.ok) return { status: 'sent' };
    return row.attempts + 1 >= MAX_ATTEMPTS ? { status: 'dead', code: failureCode(result) } : { status: 'retry', code: failureCode(result) };
  }
}
