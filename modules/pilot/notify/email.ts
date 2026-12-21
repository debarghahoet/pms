// The pilot's notification email (P12; builder D): the outbox on the existing `notification` table, in a safe mode.
// - `queueEmailFor(db, item, now)`, called by `notify` for a new item of a kind that emails, writes ONE statement: the outbox row, its
//   status worked out in SQL. A person's reminders (#1 to #4) of one IST day share one row (`pilot-reminders:<person>:<date>`, the items
//   appended to its params while it is still pending); a self feedback request has a row of its own (`pilot-sf-asked:<requestId>`).
//   Status at queue time: `suppressed` when email is paused or the person is not active; else `pending`. The queue has no environment, so
//   the staging allowlist is applied by the flush.
// - `flushOutbox(env, now)`, called by every scheduled run and by API-411, leases the due pending rows, and sends them over SMTP
//   (`smtpConfigFrom`, never the older mail API) or CAPTURES them: with no SMTP configuration, or where ENVIRONMENT is neither staging nor
//   production, nothing is ever sent. A failed send waits longer each time; the fifth failure is `dead`.
// - `emailModeOf(env)` is the one place that decides send / allowlist / capture, for the flush and for API-409.
// The `notification` table is shared with the full product: every query here names the pilot's template keys.
import { type PilotEmailMode, PILOT_NOTIFICATION_KINDS } from '@pms/contracts/api';
import { log } from '@pms/platform/log';
import { Budget, TICK_LIMITS } from '@pms/platform/quota';
import { addMs, type IsoInstant, istDate } from '@pms/platform/time';
import { activePerson, type MailMessage, type MailResult, prepare, smtpConfigFrom, smtpMailSender } from '@pms/workspace';
import { uuid } from '@pms/platform/ids';
import { type PilotEmail, PilotReminderParams, reminderEmail, selfFeedbackEmail } from './emailTemplate.ts';
import type { NotifyItem, PilotNotifyEnv } from './item.ts';

/** The outbox's template keys for the pilot's emails: a day's reminders, and a self feedback request. */
export const PILOT_TEMPLATE = { reminders: 'PLT-01', selfFeedback: 'PLT-02' } as const;
/** The same, as an SQL list: every query on the outbox names them, because the table is shared. */
export const PILOT_TEMPLATES_SQL = `('${PILOT_TEMPLATE.reminders}','${PILOT_TEMPLATE.selfFeedback}')`;

/** How many rows one flush takes (each send is a socket, of up to 30 seconds, and a subrequest). */
const FLUSH_BATCH = 20;
/** A leased row is left alone this long, so a flush that stops half way is picked up again. */
const LEASE_MS = 5 * 60_000;
/** The waits after the first, second, third and fourth failed send; the fifth failure is final. */
const RETRY_WAITS_MS = [5, 15, 60, 240].map((minutes) => minutes * 60_000);
export const MAX_ATTEMPTS = RETRY_WAITS_MS.length + 1;

const present = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && !value.startsWith('<');

/** What the site does with email, from its bindings: `send` (SMTP set, production), `allowlist` (SMTP set, staging) or `capture`. */
export function emailModeOf(env: Readonly<Record<string, unknown>>): PilotEmailMode {
  if (smtpConfigFrom(env) === null) return 'capture';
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
  if (!PILOT_NOTIFICATION_KINDS[item.kind].email) return;
  const common = { id: uuid(), person: item.personId, now };
  if (PILOT_NOTIFICATION_KINDS[item.kind].reminder) {
    const date = istDate(now);
    const entry = {
      kind: item.kind,
      count: item.params.count ?? 0,
      ...(item.params.periodId === undefined ? {} : { periodId: item.params.periodId }),
      ...(item.params.month === undefined ? {} : { month: item.params.month }),
      ...(item.dueOn === null ? {} : { dueOn: item.dueOn }),
    };
    // The day's one email: a second reminder joins it while it waits; once it is sent, captured or suppressed it stays as it was.
    await prepare(
      db,
      `${INSERT_HEAD}
     ON CONFLICT (natural_key) DO UPDATE SET params_json = json_insert(notification.params_json, '$.items[#]', json(:entry))
       WHERE notification.status = 'pending' AND (notification.lease_until IS NULL OR notification.lease_until <= :now)`,
      {
        ...common,
        key: `pilot-reminders:${item.personId}:${date}`,
        template: PILOT_TEMPLATE.reminders,
        kind: 'digest',
        params: JSON.stringify({ date, items: [entry] }),
        entry: JSON.stringify(entry),
      },
    ).run();
    return;
  }
  const request = item.dedupeKey.replace(/^sf_asked:/, '');
  await prepare(db, `${INSERT_HEAD}\n     ON CONFLICT (natural_key) DO NOTHING`, {
    ...common,
    key: `pilot-sf-asked:${request}`,
    template: PILOT_TEMPLATE.selfFeedback,
    kind: 'event',
    params: '{}',
  }).run();
}

/** Parts of the flush a test replaces: the one send. */
export interface FlushDeps {
  readonly deliver?: (message: MailMessage) => Promise<MailResult>;
}

interface DueRow {
  readonly id: string;
  readonly template_key: string;
  readonly recipient_person_id: string;
  readonly params_json: string;
  readonly attempts: number;
}

type Outcome =
  | { readonly status: 'sent' | 'captured' | 'suppressed' | 'dead'; readonly code?: string }
  | { readonly status: 'retry'; readonly code: string };

/** The message a row says, from its template and params; null for params that no longer parse (the row is given up on). */
function render(row: DueRow, appOrigin: string): PilotEmail | null {
  if (row.template_key === PILOT_TEMPLATE.selfFeedback) return selfFeedbackEmail(appOrigin);
  if (row.template_key === PILOT_TEMPLATE.reminders) {
    const parsed = PilotReminderParams.safeParse(JSON.parse(row.params_json));
    return parsed.success ? reminderEmail(parsed.data.items, appOrigin) : null;
  }
  return null;
}

/** The code a failed send leaves on its row: the step and the reply code only, never what the server said or an address. */
const failureCode = (result: Extract<MailResult, { ok: false }>): string => `smtp_${result.step.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}${result.code === null ? '' : `_${result.code}`}`;

/**
 * Sends or captures the pilot's due email; how many rows it finished (sent, captured, suppressed or given up; one waiting for a retry is
 * not finished). Rows are leased first, so two runs at once never send the same one twice.
 */
export async function flushOutbox(env: PilotNotifyEnv, now: IsoInstant, deps: FlushDeps = {}): Promise<number> {
  const db = env.DB;
  const leased = await prepare(
    db,
    `UPDATE notification SET lease_until = :lease
      WHERE id IN (SELECT id FROM notification
                    WHERE status = 'pending' AND template_key IN ${PILOT_TEMPLATES_SQL} AND next_attempt_at <= :now
                      AND (lease_until IS NULL OR lease_until <= :now)
                    ORDER BY next_attempt_at, id LIMIT ${FLUSH_BATCH})
      RETURNING id, template_key, recipient_person_id, params_json, attempts`,
    { lease: addMs(now, LEASE_MS), now },
  ).all<DueRow>();
  const rows = leased.results;
  if (rows.length === 0) return 0;

  const paused = await isEmailPaused(db);
  const mode = emailModeOf(env);
  const allowed = allowlistOf(env);
  const config = smtpConfigFrom(env);
  const appOrigin = present(env['APP_ORIGIN']) ? env['APP_ORIGIN'].replace(/\/+$/, '') : '';
  const sender = config === null ? null : smtpMailSender(config, new Budget(TICK_LIMITS));
  const deliver =
    deps.deliver ??
    (sender === null
      ? null
      : (sender.deliver ?? (async (message: MailMessage): Promise<MailResult> => ((await sender.send(message)) ? { ok: true } : { ok: false, step: 'send', code: null }))));

  const done: Record<string, number> = { sent: 0, captured: 0, suppressed: 0, dead: 0, retry: 0 };
  for (const row of rows) {
    const outcome = await decide(row);
    done[outcome.status] = (done[outcome.status] ?? 0) + 1;
    const attempts = row.attempts + (outcome.status === 'sent' || outcome.status === 'retry' || outcome.status === 'dead' ? 1 : 0);
    await prepare(
      db,
      `UPDATE notification SET status = :status, attempts = :attempts, lease_until = NULL, last_error_code = :code,
              sent_at = CASE WHEN :status = 'sent' THEN :now ELSE sent_at END, next_attempt_at = :next WHERE id = :id`,
      {
        id: row.id,
        status: outcome.status === 'retry' ? 'pending' : outcome.status,
        attempts,
        code: outcome.code ?? null,
        now,
        next: outcome.status === 'retry' ? addMs(now, RETRY_WAITS_MS[attempts - 1] ?? RETRY_WAITS_MS[RETRY_WAITS_MS.length - 1] ?? 0) : now,
      },
    ).run();
  }
  log.info('pilot.notify.email_flushed', { ...done });
  return rows.length - (done['retry'] ?? 0);

  async function decide(row: DueRow): Promise<Outcome> {
    const message = render(row, appOrigin);
    if (message === null) return { status: 'dead', code: 'params_unreadable' };
    if (paused) return { status: 'suppressed' }; // a pause stops mail that was queued before it, too
    const person = await prepare(db, `SELECT p.work_email AS address, (${activePerson('p')}) AS active FROM person p WHERE p.id = :id`, { id: row.recipient_person_id }).first<{
      address: string;
      active: number;
    }>();
    if (person === null || person.active !== 1) return { status: 'suppressed' };
    if (mode === 'capture' || deliver === null) return { status: 'captured' };
    if (mode === 'allowlist' && !allowed.has(person.address.toLowerCase())) return { status: 'suppressed' };
    const result = await deliver({ to: person.address, subject: message.subject, text: message.text, html: message.html, date: now });
    if (result.ok) return { status: 'sent' };
    return row.attempts + 1 >= MAX_ATTEMPTS ? { status: 'dead', code: failureCode(result) } : { status: 'retry', code: failureCode(result) };
  }
}
