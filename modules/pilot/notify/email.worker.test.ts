// The pilot's email outbox (P12, builder D) on a database as production starts: reminders of one person on one day share one row, a
// self feedback request has its own, the status at queue time (paused, inactive), the flush in its three modes (capture, allowlist, send),
// retries and the fifth failure, the pause stopping mail already queued, rows of the full product left alone, the lease (it outlasts the
// worst batch, and a row another run has taken is neither sent nor overwritten), and the admin's settings (API-409, API-410). Synthetic
// people only; nothing is sent: the send is a fake.
import { env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MailMessage, type MailResult, SMTP_WORST_CASE_MS } from '@pms/workspace';
import { PILOT_NOTIFY_ENDPOINTS, type PilotNotifySettings } from '@pms/contracts/api';
import { addMs, type IsoInstant } from '@pms/platform/time';
import { call, createTestOrg, NOW, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { allowlistOf, emailModeOf, FLUSH_BATCH, FLUSH_RUN_MS, flushOutbox, LEASE_MS, MAX_ATTEMPTS, PILOT_TEMPLATE } from './email.ts';
import { notify, settle } from './notify.ts';
import { settingsRoutes } from './settings.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM notification'), env.DB.prepare('DELETE FROM pilot_notification'), env.DB.prepare('DELETE FROM pilot_setting')]);
  await env.DB.prepare('UPDATE person SET suspended = 0, version = version + 1 WHERE suspended = 1').run();
});

const at = (iso: string) => iso as IsoInstant;
const SMTP = {
  SMTP_HOST: 'smtp.synthetic.example',
  SMTP_PORT: '465',
  SMTP_USERNAME: 'sender',
  SMTP_PASSWORD: 'not-a-real-password',
  MAIL_FROM: 'Performance <noreply@synthetic.example>',
  APP_ORIGIN: 'https://app.synthetic.example',
};
// Sending is opt-in from the deploy (MAIL_SEND "on"), as deploy-pilot.yml passes it.
// production lists its domains; outside production synthetic.example is always one
const production = { DB: env.DB, ENVIRONMENT: 'production', ALLOWED_HD: 'synthetic.example', MAIL_SEND: 'on', ...SMTP };
const staging = (allow: string) => ({ DB: env.DB, ENVIRONMENT: 'staging', MAIL_SEND: 'on', MAIL_ALLOWLIST: allow, ...SMTP });
// The local site as docs/dev/pilot.md runs it: the pilot's config says ENVIRONMENT = "staging", SMTP secrets may be set, nothing opts in to sending.
const local = { DB: env.DB, ENVIRONMENT: 'staging', MAIL_ALLOWLIST: 'someone@synthetic.example', ...SMTP, APP_ORIGIN: 'http://localhost:8787' };

interface Row {
  natural_key: string;
  template_key: string;
  kind: string;
  recipient_person_id: string;
  params_json: string;
  status: string;
  attempts: number;
  next_attempt_at: string;
  lease_until: string | null;
  sent_at: string | null;
  last_error_code: string | null;
}
const outbox = () =>
  rows<Row>(
    `SELECT natural_key, template_key, kind, recipient_person_id, params_json, status, attempts, next_attempt_at, lease_until, sent_at, last_error_code
       FROM notification WHERE template_key IN ('PLT-01','PLT-02') ORDER BY natural_key`,
  );

const reminder = (who: string, key: string, over: Partial<Parameters<typeof notify>[1]> = {}, now: IsoInstant = NOW) =>
  notify(env.DB, { personId: who, kind: 'rating_due', dedupeKey: key, params: { count: 3, periodId: '2026-11' }, dueOn: '2026-12-31' as never, ...over }, now);

/** A send that records what it was given and says yes. */
const recorder = () => {
  const sent: MailMessage[] = [];
  return { sent, deliver: (message: MailMessage): Promise<MailResult> => (sent.push(message), Promise.resolve({ ok: true } as const)) };
};

describe('queueing', () => {
  it("makes one email of a person's reminders for an IST day, in the order they were made", async () => {
    await reminder(org.managerA.id, 'rating_due:a:2026-11');
    await reminder(org.managerA.id, 'rating_last:a:2026-11', { kind: 'rating_last_call' });
    await reminder(org.managerA.id, 'checkin_due:a:2026-11', { kind: 'checkin_due', params: { count: 1, month: '2026-11' } });
    const made = await outbox();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ natural_key: `pilot-reminders:${org.managerA.id}:2026-12-09`, template_key: PILOT_TEMPLATE.reminders, kind: 'digest', status: 'pending', attempts: 0, next_attempt_at: NOW });
    const params = JSON.parse(made[0]?.params_json ?? '{}') as { date: string; items: { key: string; kind: string; count: number; periodId?: string; month?: string; dueOn?: string }[] };
    expect(params.date).toBe('2026-12-09');
    expect(params.items).toEqual([
      { key: 'rating_due:a:2026-11', kind: 'rating_due', count: 3, periodId: '2026-11', dueOn: '2026-12-31' },
      { key: 'rating_last:a:2026-11', kind: 'rating_last_call', count: 3, periodId: '2026-11', dueOn: '2026-12-31' },
      { key: 'checkin_due:a:2026-11', kind: 'checkin_due', count: 1, month: '2026-11', dueOn: '2026-12-31' },
    ]);
  });

  it('keeps a person and an IST day to one email each: another person, or the next IST day, has their own', async () => {
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerB.id, 'k:2');
    await reminder(org.managerA.id, 'k:3', {}, at('2026-12-09T18:29:59.000Z')); // 23:59 IST: still the 9th
    await reminder(org.managerA.id, 'k:4', {}, at('2026-12-09T18:30:00.000Z')); // 00:00 IST: the 10th
    expect((await outbox()).map((r) => r.natural_key)).toEqual(
      [`pilot-reminders:${org.managerA.id}:2026-12-09`, `pilot-reminders:${org.managerA.id}:2026-12-10`, `pilot-reminders:${org.managerB.id}:2026-12-09`].sort(),
    );
  });

  it("does not add to the day's email once it has been handled: at most one reminder email a person a day", async () => {
    await reminder(org.managerA.id, 'k:first');
    await flushOutbox({ DB: env.DB }, NOW); // captured
    await reminder(org.managerA.id, 'k:second');
    const made = await outbox();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ status: 'captured' });
    expect((JSON.parse(made[0]?.params_json ?? '{}') as { items: unknown[] }).items).toHaveLength(1);
    expect(await rows('SELECT 1 FROM pilot_notification WHERE dedupe_key = ?1', 'k:second')).toHaveLength(1); // the inbox item is there all the same
  });

  it('does not add to a row that a flush has leased', async () => {
    await reminder(org.managerA.id, 'k:first');
    await env.DB.prepare(`UPDATE notification SET lease_until = '2026-12-09T05:35:00.000Z'`).run();
    await reminder(org.managerA.id, 'k:second');
    expect((JSON.parse((await outbox())[0]?.params_json ?? '{}') as { items: unknown[] }).items).toHaveLength(1);
  });

  it('does not add to a row whose lease has run out either: that flush may still be sending what it read', async () => {
    await reminder(org.managerA.id, 'k:first');
    await env.DB.prepare(`UPDATE notification SET lease_until = '2026-12-09T05:00:00.000Z'`).run(); // before NOW
    await reminder(org.managerA.id, 'k:second');
    expect((JSON.parse((await outbox())[0]?.params_json ?? '{}') as { items: unknown[] }).items).toHaveLength(1);
  });

  it('gives a self feedback request an email of its own, once', async () => {
    const input = { personId: org.reportA1.id, kind: 'self_feedback_asked' as const, dedupeKey: 'sf_asked:req-1', subjectId: 'req-1' };
    expect(await notify(env.DB, input, NOW)).toBe(true);
    expect(await notify(env.DB, input, NOW)).toBe(false);
    await notify(env.DB, { ...input, dedupeKey: 'sf_asked:req-2' }, NOW);
    expect(await outbox()).toMatchObject([
      { natural_key: 'pilot-sf-asked:req-1', template_key: PILOT_TEMPLATE.selfFeedback, kind: 'event', status: 'pending', params_json: '{}' },
      { natural_key: 'pilot-sf-asked:req-2', template_key: PILOT_TEMPLATE.selfFeedback },
    ]);
  });

  it('suppresses at queue time when email is paused or the person is not active', async () => {
    await env.DB.prepare(`INSERT INTO pilot_setting (key, value_json, updated_by, created_at, updated_at) VALUES ('email_paused', 'true', ?1, ?2, ?2)`).bind(org.admin.id, NOW).run();
    await reminder(org.managerA.id, 'k:paused');
    await env.DB.prepare(`DELETE FROM pilot_setting`).run();
    await env.DB.prepare('UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1').bind(org.managerB.id).run();
    await reminder(org.managerB.id, 'k:suspended');
    await reminder(org.head.id, 'k:fine');
    const status = Object.fromEntries((await outbox()).map((r) => [r.recipient_person_id, r.status]));
    expect(status).toEqual({ [org.managerA.id]: 'suppressed', [org.managerB.id]: 'suppressed', [org.head.id]: 'pending' });
  });
});

describe('flushing', () => {
  it('captures every email where no SMTP is set or the site is local (no MAIL_SEND), and sends none', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    expect(await flushOutbox({ DB: env.DB, ENVIRONMENT: 'production', ALLOWED_HD: 'synthetic.example' }, NOW, { deliver })).toBe(1); // production without SMTP secrets
    await reminder(org.managerB.id, 'k:2');
    expect(await flushOutbox(local, NOW, { deliver })).toBe(1); // SMTP set, local environment
    expect(sent).toEqual([]);
    expect((await outbox()).map((r) => [r.status, r.sent_at, r.lease_until])).toEqual([['captured', null, null], ['captured', null, null]]);
  });

  it('sends in production to the person, with counts, the period and a link, and no names or text', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerA.id, 'k:2', { kind: 'rating_last_call' });
    await notify(env.DB, { personId: org.reportA1.id, kind: 'self_feedback_asked', dedupeKey: 'sf_asked:x' }, NOW);
    expect(await flushOutbox(production, NOW, { deliver })).toBe(2);
    expect(sent.map((m) => m.to).sort()).toEqual([org.managerA.email, org.reportA1.email].sort());
    const reminders = sent.find((m) => m.to === org.managerA.email);
    expect(reminders).toMatchObject({ subject: 'You have 2 reminders in the performance workspace', date: NOW });
    expect(reminders?.text).toContain('Rate 3 KPIs for November 2026 by 31 December 2026.');
    expect(reminders?.text).toContain('Last call: rate 3 KPIs for November 2026 by 31 December 2026.');
    expect(reminders?.text).toContain('Open My team: https://app.synthetic.example/team');
    expect(reminders?.html).toContain('href="https://app.synthetic.example/team"');
    const feedback = sent.find((m) => m.to === org.reportA1.email);
    expect(feedback?.subject).toBe("You've been asked for self feedback");
    expect(feedback?.text).toContain('https://app.synthetic.example/self-feedback');
    for (const message of sent) expect(`${message.subject} ${message.text} ${message.html}`).not.toMatch(/Manager A|Report A1|Department|synthetic\.example\/(?!team|self-feedback)/);
    expect((await outbox()).map((r) => [r.status, r.attempts, r.sent_at, r.lease_until])).toEqual([['sent', 1, NOW, null], ['sent', 1, NOW, null]]);
  });

  it('on staging sends only to the allowlist, and an empty allowlist sends to nobody', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerB.id, 'k:2');
    await flushOutbox(staging(` ${org.managerA.email.toUpperCase()} , someone.else@synthetic.example`), NOW, { deliver });
    expect(sent.map((m) => m.to)).toEqual([org.managerA.email]);
    expect((await outbox()).map((r) => r.status).sort()).toEqual(['sent', 'suppressed']);
    await reminder(org.head.id, 'k:3');
    await flushOutbox(staging(''), NOW, { deliver });
    expect(sent).toHaveLength(1);
    expect(allowlistOf({ MAIL_ALLOWLIST: '<set by deploy>' }).size).toBe(0);
    expect([...allowlistOf({ MAIL_ALLOWLIST: 'A@x.example,, b@x.example ' })]).toEqual(['a@x.example', 'b@x.example']);
  });

  it('is one decision for the flush and for the settings: send, allowlist or capture', () => {
    expect(emailModeOf(production)).toBe('send');
    expect(emailModeOf(staging('a@x.example'))).toBe('allowlist');
    expect(emailModeOf(local)).toBe('capture'); // ENVIRONMENT "staging" with SMTP and an allowlist, as run locally: still capture
    expect(emailModeOf({ ...local, MAIL_SEND: 'ON' })).toBe('capture'); // exactly "on"
    expect(emailModeOf({ ...local, MAIL_SEND: 'true' })).toBe('capture');
    expect(emailModeOf({ ...production, MAIL_SEND: undefined })).toBe('capture');
    expect(emailModeOf({ ...staging('a@x.example'), MAIL_SEND: '' })).toBe('capture');
    expect(emailModeOf({ ENVIRONMENT: 'production' })).toBe('capture');
    expect(emailModeOf({ ENVIRONMENT: 'production', ...SMTP, SMTP_PORT: '25' })).toBe('capture');
  });

  it('waits longer after each failed send, gives up at the fifth, and leaves only the step and code on the row', async () => {
    const failing = (): Promise<MailResult> => Promise.resolve({ ok: false, step: 'auth', code: 535 });
    await reminder(org.managerA.id, 'k:1');
    const waits = [5, 15, 60, 240];
    let now = Date.parse(NOW);
    for (const [i, minutes] of waits.entries()) {
      const when = new Date(now).toISOString() as IsoInstant;
      expect(await flushOutbox(production, when, { deliver: failing }), `attempt ${i + 1} finishes nothing`).toBe(0);
      const [row] = await outbox();
      expect(row).toMatchObject({ status: 'pending', attempts: i + 1, last_error_code: 'smtp_auth_535', lease_until: null });
      expect(Date.parse(row?.next_attempt_at ?? '') - now).toBe(minutes * 60_000);
      expect(await flushOutbox(production, new Date(now + minutes * 60_000 - 1).toISOString() as IsoInstant, { deliver: failing })).toBe(0); // not yet due
      expect((await outbox())[0]?.attempts).toBe(i + 1);
      now += minutes * 60_000;
    }
    expect(await flushOutbox(production, new Date(now).toISOString() as IsoInstant, { deliver: failing })).toBe(1);
    expect(await outbox()).toMatchObject([{ status: 'dead', attempts: MAX_ATTEMPTS, last_error_code: 'smtp_auth_535' }]);
    expect(await flushOutbox(production, new Date(now + 86_400_000).toISOString() as IsoInstant, { deliver: failing })).toBe(0); // dead is final
  });

  it('sends a retried email once it succeeds', async () => {
    await reminder(org.managerA.id, 'k:1');
    await flushOutbox(production, NOW, { deliver: () => Promise.resolve({ ok: false, step: 'connect', code: null }) });
    expect((await outbox())[0]).toMatchObject({ status: 'pending', last_error_code: 'smtp_connect' });
    const { sent, deliver } = recorder();
    const later = at('2026-12-09T05:35:00.000Z');
    expect(await flushOutbox(production, later, { deliver })).toBe(1);
    expect(sent).toHaveLength(1);
    expect((await outbox())[0]).toMatchObject({ status: 'sent', attempts: 2, sent_at: later });
  });

  it('does not send mail queued before a pause, nor a leased row, nor a row of the full product', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerB.id, 'k:2');
    await env.DB.prepare(`UPDATE notification SET lease_until = '2026-12-09T05:35:00.000Z' WHERE recipient_person_id = ?1`).bind(org.managerB.id).run();
    await env.DB.prepare(
      `INSERT INTO notification (id, natural_key, template_key, kind, recipient_person_id, params_json, status, attempts, next_attempt_at, created_at)
       VALUES ('ntf-product', 'shared:product', 'NTF-03', 'event', ?1, '{}', 'pending', 0, ?2, ?2)`,
    ).bind(org.head.id, NOW).run();
    await env.DB.prepare(`INSERT INTO pilot_setting (key, value_json, updated_by, created_at, updated_at) VALUES ('email_paused', 'true', ?1, ?2, ?2)`).bind(org.admin.id, NOW).run();
    expect(await flushOutbox(production, NOW, { deliver })).toBe(1); // only Manager A's, which the pause suppresses
    expect(sent).toEqual([]);
    expect((await outbox()).map((r) => [r.recipient_person_id, r.status])).toEqual(expect.arrayContaining([[org.managerA.id, 'suppressed'], [org.managerB.id, 'pending']]));
    expect(await rows<{ status: string }>(`SELECT status FROM notification WHERE id = 'ntf-product'`)).toEqual([{ status: 'pending' }]);
  });

  it('suppresses at send time for a person who has stopped being active since the email was queued', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    await env.DB.prepare('UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1').bind(org.managerA.id).run();
    await flushOutbox(production, NOW, { deliver });
    expect(sent).toEqual([]);
    expect((await outbox())[0]?.status).toBe('suppressed');
  });

  it('gives up on a row whose params cannot be read, without sending', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:1');
    await env.DB.prepare(`UPDATE notification SET params_json = '{"date":"2026-12-09","items":[{"kind":"rating_due","count":1,"title":"x"}]}'`).run();
    await flushOutbox(production, NOW, { deliver });
    expect(sent).toEqual([]);
    expect((await outbox())[0]).toMatchObject({ status: 'dead', last_error_code: 'params_unreadable' });
  });
});

describe('what the email asks about is still open when it goes (D5, P12-ACC-2)', () => {
  const ask = (request: string, now: IsoInstant = NOW) => notify(env.DB, { personId: org.reportA1.id, kind: 'self_feedback_asked', dedupeKey: `sf_asked:${request}`, subjectId: request }, now);
  const statusOf = async () => (await outbox()).map((r) => [r.status, r.last_error_code]);

  it('does not send a request for self feedback that was withdrawn or answered before the flush', async () => {
    const { sent, deliver } = recorder();
    await ask('req-withdrawn');
    await ask('req-open');
    await settle(env.DB, 'sf_asked:req-withdrawn', NOW);
    expect(await flushOutbox(production, NOW, { deliver })).toBe(2);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe("You've been asked for self feedback");
    expect(await outbox()).toMatchObject([
      { natural_key: 'pilot-sf-asked:req-open', status: 'sent' },
      { natural_key: 'pilot-sf-asked:req-withdrawn', status: 'suppressed', last_error_code: 'no_longer_open', sent_at: null },
    ]);
  });

  it('does not send a request whose inbox item is gone, and does not capture it either', async () => {
    const { sent, deliver } = recorder();
    await ask('req-gone');
    await env.DB.prepare(`DELETE FROM pilot_notification WHERE dedupe_key = 'sf_asked:req-gone'`).run();
    await flushOutbox(production, NOW, { deliver });
    expect(sent).toEqual([]);
    await ask('req-settled');
    await settle(env.DB, 'sf_asked:req-settled', NOW);
    await flushOutbox({ DB: env.DB }, NOW); // capture mode: a settled row is not "what would go out"
    expect(await statusOf()).toEqual([['suppressed', 'no_longer_open'], ['suppressed', 'no_longer_open']]);
  });

  it("drops the reminders that were settled since the day's email was queued, and sends the rest", async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'rating_due:a:2026-11');
    await reminder(org.managerA.id, 'checkin_due:a:2026-11', { kind: 'checkin_due', params: { count: 1, month: '2026-11' } });
    await settle(env.DB, 'rating_due:a:2026-11', NOW); // the manager rated everything at 09:05
    expect(await flushOutbox(production, NOW, { deliver })).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain('Check in on 1 KPI for November 2026');
    expect(sent[0]?.text).not.toContain('Rate 3 KPIs');
    expect(sent[0]?.subject).toBe('You have 1 KPI to check in on for November 2026');
  });

  it('suppresses the whole digest when every reminder in it is settled or past its deadline', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:done');
    await reminder(org.managerB.id, 'k:late', { dueOn: '2026-12-09' as never });
    await settle(env.DB, 'k:done', NOW);
    const nextDay = at('2026-12-10T05:00:00.000Z'); // the deadline of k:late was yesterday
    expect(await flushOutbox(production, nextDay, { deliver })).toBe(2);
    expect(sent).toEqual([]);
    expect(await outbox()).toMatchObject([{ status: 'suppressed', last_error_code: 'no_longer_open' }, { status: 'suppressed', last_error_code: 'no_longer_open' }]);
  });

  it('keeps sending a reminder that is open, and an entry queued before keys were kept', async () => {
    const { sent, deliver } = recorder();
    await reminder(org.managerA.id, 'k:open');
    await env.DB.prepare(`UPDATE notification SET params_json = ?1`)
      .bind(JSON.stringify({ date: '2026-12-09', items: [{ kind: 'rating_due', count: 2, periodId: '2026-11', dueOn: '2026-12-31' }, { key: 'k:open', kind: 'checkin_due', count: 1, month: '2026-11' }] }))
      .run();
    await flushOutbox(production, NOW, { deliver });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain('Rate 2 KPIs for November 2026');
    expect(sent[0]?.text).toContain('Check in on 1 KPI for November 2026');
  });
});

describe('events first, and a run that drains the queue (D4)', () => {
  const day = (i: number): IsoInstant => new Date(Date.parse(NOW) - i * 86_400_000).toISOString() as IsoInstant;
  /** `n` reminder emails of one person, each on an earlier IST day than NOW: all older than anything queued at NOW. */
  const backlog = async (n: number) => {
    for (let i = 1; i <= n; i += 1) await reminder(org.managerA.id, `k:${i}`, { dueOn: '2027-12-31' as never }, day(i));
  };
  const pending = async () => (await outbox()).filter((r) => r.status === 'pending').length;

  it('sends a request for self feedback before a backlog of reminders that is older and longer than a batch', async () => {
    const { sent, deliver } = recorder();
    await backlog(FLUSH_BATCH + 5);
    await notify(env.DB, { personId: org.reportA1.id, kind: 'self_feedback_asked', dedupeKey: 'sf_asked:late', subjectId: 'late' }, NOW);
    await flushOutbox(production, NOW, { deliver });
    expect(sent[0]).toMatchObject({ to: org.reportA1.email, subject: "You've been asked for self feedback" });
  });

  it('takes batch after batch in one run until nothing is due, not one batch of 20', async () => {
    const { sent, deliver } = recorder();
    await backlog(FLUSH_BATCH * 2 + 5);
    expect(await flushOutbox(production, NOW, { deliver })).toBe(FLUSH_BATCH * 2 + 5);
    expect(sent).toHaveLength(FLUSH_BATCH * 2 + 5);
    expect(await pending()).toBe(0);
  });

  it("stops when the run's time is used, and the next run takes the rest", async () => {
    const { sent, deliver } = recorder();
    await backlog(FLUSH_BATCH + 5);
    let ticks = 0;
    const clock = () => (ticks++ === 0 ? 0 : FLUSH_RUN_MS); // the first batch uses the whole run
    expect(await flushOutbox(production, NOW, { deliver, clock })).toBe(FLUSH_BATCH);
    expect(await pending()).toBe(5);
    expect(await flushOutbox(production, NOW, { deliver })).toBe(5);
    expect(sent).toHaveLength(FLUSH_BATCH + 5);
  });

  it("holds a later batch's rows from when that batch took them, so the lease outlasts its own sends", async () => {
    await backlog(FLUSH_BATCH + 1);
    const leases = new Set<string | null | undefined>();
    let ticks = 0;
    const clock = () => (ticks++ === 0 ? 0 : 60_000);
    await flushOutbox(production, NOW, {
      clock,
      deliver: async () => (leases.add((await rows<{ lease_until: string | null }>(`SELECT lease_until FROM notification WHERE lease_until IS NOT NULL LIMIT 1`))[0]?.lease_until), { ok: true }),
    });
    expect([...leases].sort()).toEqual([addMs(NOW, LEASE_MS), addMs(NOW, 60_000 + LEASE_MS)].sort());
  });
});

describe('the lease', () => {
  /** A later run's lease: not this run's (NOW + LEASE_MS). */
  const THEIRS = '2026-12-09T09:00:00.000Z';
  let warned: string[];
  beforeEach(() => {
    warned = [];
    vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => void warned.push(args.map(String).join(' ')));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const leaseOf = async (person: string) => (await rows<{ lease_until: string | null }>(`SELECT lease_until FROM notification WHERE recipient_person_id = ?1`, person))[0]?.lease_until;
  /** Another run takes the lease of the rows of `where` (an SQL condition on the recipient's address, given `?1`). */
  const steal = (where: string, to: string) =>
    env.DB.prepare(`UPDATE notification SET lease_until = ?2 WHERE template_key IN ('PLT-01','PLT-02') AND recipient_person_id IN (SELECT id FROM person WHERE ${where})`)
      .bind(to, THEIRS)
      .run();

  it('outlasts the worst batch: every row taking the longest a send can', async () => {
    expect(LEASE_MS).toBeGreaterThan(FLUSH_BATCH * SMTP_WORST_CASE_MS);
    await reminder(org.managerA.id, 'k:1');
    const during: (string | null | undefined)[] = [];
    await flushOutbox(production, NOW, { deliver: async () => (during.push(await leaseOf(org.managerA.id)), { ok: true }) });
    expect(during).toEqual([addMs(NOW, LEASE_MS)]);
    expect(await leaseOf(org.managerA.id)).toBeNull();
  });

  it('does not send, nor overwrite, a row whose lease another run took while this run was sending another', async () => {
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerB.id, 'k:2');
    const sent: string[] = [];
    // the first send (whichever row it is) is slow: meanwhile another run takes the other row
    const deliver = async (message: MailMessage): Promise<MailResult> => {
      if (sent.length === 0) await steal('work_email <> ?1', message.to);
      sent.push(message.to);
      return { ok: true };
    };
    expect(await flushOutbox(production, NOW, { deliver })).toBe(1);
    expect(sent).toHaveLength(1);
    const other = sent[0] === org.managerA.email ? org.managerB.id : org.managerA.id;
    const [theirs] = await rows<Row>(`SELECT * FROM notification WHERE recipient_person_id = ?1`, other);
    expect(theirs).toMatchObject({ status: 'pending', attempts: 0, lease_until: THEIRS, sent_at: null, last_error_code: null });
    expect(warned.filter((line) => line.includes('pilot.notify.lease_lost'))).toHaveLength(1);
  });

  it('does not overwrite, nor count, a row whose lease another run took during its own send', async () => {
    await reminder(org.managerA.id, 'k:1');
    const deliver = async (message: MailMessage): Promise<MailResult> => (await steal('work_email = ?1', message.to), { ok: true });
    expect(await flushOutbox(production, NOW, { deliver })).toBe(0);
    expect((await outbox())[0]).toMatchObject({ status: 'pending', attempts: 0, lease_until: THEIRS, sent_at: null });
    expect(warned.filter((line) => line.includes('pilot.notify.lease_lost'))).toHaveLength(1);
  });
});

describe('the settings (API-409, API-410)', () => {
  const settings = (id: string, ctx: Awaited<ReturnType<TestOrg['ctx']>>, body?: unknown) => call<PilotNotifySettings>(settingsRoutes, id, ctx, body === undefined ? {} : { body });

  it("shows an admin the pause switch, the pilot's counts by status (the full product's rows left out) and the mode", async () => {
    await reminder(org.managerA.id, 'k:1');
    await reminder(org.managerB.id, 'k:2');
    await flushOutbox({ DB: env.DB }, NOW); // both captured
    await reminder(org.head.id, 'k:3'); // pending
    await env.DB.prepare(
      `INSERT INTO notification (id, natural_key, template_key, kind, recipient_person_id, params_json, status, attempts, next_attempt_at, created_at)
       VALUES ('ntf-product', 'shared:product', 'NTF-03', 'event', ?1, '{}', 'pending', 0, ?2, ?2)`,
    ).bind(org.head.id, NOW).run();
    expect(await settings('API-409', await org.ctx(org.admin, { env: staging('a@x.example') }))).toEqual({
      emailPaused: false,
      outbox: { pending: 1, sent: 0, failed: 0, captured: 2, suppressed: 0 },
      mode: 'allowlist',
    });
    expect((await settings('API-409', await org.ctx(org.admin, { env: {} }))).mode).toBe('capture');
    expect((await settings('API-409', await org.ctx(org.admin, { env: production }))).mode).toBe('send');
    expect((await settings('API-409', await org.ctx(org.admin, { env: local }))).mode).toBe('capture'); // the local run: SMTP set, ENVIRONMENT staging, no MAIL_SEND
  });

  it('pauses and resumes, audited, and a second change is an update the version trigger accepts', async () => {
    const ctx = await org.ctx(org.admin, { env: {} });
    expect(await settings('API-410', ctx, { emailPaused: true })).toMatchObject({ emailPaused: true });
    expect(await settings('API-409', ctx)).toMatchObject({ emailPaused: true });
    expect(await settings('API-410', ctx, { emailPaused: false })).toMatchObject({ emailPaused: false });
    expect(await rows('SELECT value_json, version, updated_by FROM pilot_setting')).toEqual([{ value_json: 'false', version: 2, updated_by: org.admin.id }]);
    expect(await rows<{ n: number }>(`SELECT count(*) AS n FROM audit_event WHERE action = 'workspace.setting' AND resource_type = 'pilot_setting'`)).toEqual([{ n: 2 }]);
  });

  it('is for admins alone: anyone else is told it is not there, and nothing changes', async () => {
    for (const who of [org.managerA, org.reportA1]) {
      const ctx = await org.ctx(who, { env: {} });
      await expect(settings('API-409', ctx)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(settings('API-410', ctx, { emailPaused: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect(await rows('SELECT 1 FROM pilot_setting')).toEqual([]);
    expect(PILOT_NOTIFY_ENDPOINTS['API-410'].method).toBe('POST');
  });

  it('refuses a body that is not exactly the switch', async () => {
    const ctx = await org.ctx(org.admin, { env: {} });
    await expect(settings('API-410', ctx, { emailPaused: 'yes' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(settings('API-410', ctx, { emailPaused: true, extra: 1 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
