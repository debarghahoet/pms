// The Keka webhook's request handling: the key header, the body cap, the body formats, the company check, and what it
// answers. Keka is a fake behind `fetch`; the people are synthetic.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PILOT_KEKA_WEBHOOK_MAX_BYTES } from '@pms/contracts/api';
import { createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { asSystem, fakeKeka, KEKA_ENV, kekaEmployee } from './keka-fakes.ts';
import { resetKekaTokenCache } from './keka-client.ts';
import { handleKekaWebhook, kekaWebhookEnabled, sameSecret } from './keka-webhook.ts';

const KEY = 'k'.repeat(40);
const env = { ...KEKA_ENV, KEKA_WEBHOOK_KEY: KEY };
let org: TestOrg;

beforeAll(async () => {
  org = await createTestOrg();
  await (await org.ctx(org.admin)).db.prepare(`UPDATE org_unit SET hr_system_id = 'kd-Department A', version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
});
beforeEach(() => resetKekaTokenCache());

const asKeka = (body: BodyInit | null, headers: Record<string, string> = {}, key: string | null = KEY): Request =>
  new Request('https://pms.test/api/v1/webhooks/keka', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key === null ? {} : { 'x-pms-webhook-key': key }), ...headers },
    body,
  });
const json = (o: unknown) => JSON.stringify(o);
const good = { employeeIndentifier: 'K-1', eventType: 'Employee Added', subDomain: 'acme.keka.com' };

async function handle(req: Request, keka = fakeKeka(), extra: Record<string, unknown> = {}) {
  return handleKekaWebhook(req, { env: { ...env, ...extra }, context: async () => asSystem(await org.ctx(org.admin)), fetch: keka.fetch });
}

describe('the key', () => {
  it('compares secrets by digest and mounts only for a long, real key', async () => {
    expect(await sameSecret('abc', 'abc')).toBe(true);
    expect(await sameSecret('abc', 'abd')).toBe(false);
    expect(await sameSecret('', 'abc')).toBe(false);
    expect(kekaWebhookEnabled({ KEKA_WEBHOOK_KEY: KEY })).toBe(true);
    for (const bad of [undefined, '', '   ', 'short', 'x'.repeat(31), ' '.repeat(40), '<set it>' + 'x'.repeat(40)]) expect(kekaWebhookEnabled({ KEKA_WEBHOOK_KEY: bad }), String(bad)).toBe(false);
  });

  it('refuses a missing or wrong key with 401, before reading anything else', async () => {
    const keka = fakeKeka();
    await expect(handle(asKeka(json(good), {}, null), keka)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(handle(asKeka(json(good), {}, 'wrong'), keka)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(handle(asKeka(json(good), {}, KEY.slice(1)), keka)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(handle(asKeka('not even json', {}, 'wrong'), keka)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(keka.calls).toEqual([]);
  });

  it('treats a key saved with a trailing newline as the key', async () => {
    const out = await handle(asKeka(json({ ...good, eventType: 'Employee Birthday' })), fakeKeka(), { KEKA_WEBHOOK_KEY: `${KEY}\n` });
    expect(out.httpStatus).toBe(200);
    expect(kekaWebhookEnabled({ KEKA_WEBHOOK_KEY: `${KEY}\n` })).toBe(true);
    expect(kekaWebhookEnabled({ KEKA_WEBHOOK_KEY: `${'x'.repeat(31)}\n` })).toBe(false);
  });

  it('accepts the right key', async () => {
    const out = await handle(asKeka(json({ ...good, eventType: 'Employee Birthday' })));
    expect(out).toEqual({ httpStatus: 200, body: { ok: true, status: 'ignored' } });
  });
});

describe('the body', () => {
  it('refuses a body over 16 KB: by its header, and when no header declares it', async () => {
    const big = 'x'.repeat(PILOT_KEKA_WEBHOOK_MAX_BYTES + 1);
    await expect(handle(asKeka(big, { 'content-length': String(big.length) }))).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    // a stream with no length: refused as it arrives, and before the key is looked at
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 20; i++) c.enqueue(new TextEncoder().encode('y'.repeat(1024)));
        c.close();
      },
    });
    const req = new Request('https://pms.test/api/v1/webhooks/keka', { method: 'POST', headers: { 'x-pms-webhook-key': 'wrong' }, body: stream, duplex: 'half' } as RequestInit);
    await expect(handle(req)).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('accepts Keka\'s own spelling, the right spelling, JSON and form-encoded', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-1', kekaEmployee('K-1'));
    const form = (o: Record<string, string>) => asKeka(new URLSearchParams(o).toString(), { 'content-type': 'application/x-www-form-urlencoded' });
    for (const req of [
      asKeka(json(good)),
      asKeka(json({ employeeIdentifier: 'K-1', eventType: 'Employee Birthday', subDomain: 'acme.keka.com' })),
      form({ employeeIndentifier: 'K-1', eventType: 'Employee Birthday', subDomain: 'acme.keka.com' }),
      asKeka(json({ ...good, eventType: 'Employee Birthday', extra: 'ignored' })),
      asKeka(new URLSearchParams({ employeeIndentifier: 'K-1', eventType: 'Employee Birthday', subDomain: 'acme.keka.com' }).toString(), { 'content-type': 'text/plain' }),
    ]) {
      expect((await handle(req, keka)).body.ok, String(req.headers.get('content-type'))).toBe(true);
    }
  });

  it('answers 400 for a body it cannot use, naming fields and never the values', async () => {
    const bad: BodyInit[] = [
      'not json {',
      json({}),
      json({ ...good, employeeIndentifier: undefined }),
      json({ ...good, employeeIndentifier: '../../etc/passwd' }),
      json({ ...good, employeeIndentifier: 'a b' }),
      json({ ...good, employeeIndentifier: '.' }),
      json({ ...good, employeeIndentifier: '..' }),
      json({ ...good, employeeIndentifier: '...' }),
      json({ ...good, employeeIndentifier: 'x'.repeat(101) }),
      json({ ...good, employeeIndentifier: 12 }),
      json({ ...good, eventType: '' }),
      json({ ...good, eventType: 'e'.repeat(81) }),
      json({ ...good, subDomain: ['acme'] }),
      json([good]),
      json('text'),
      json(null),
    ];
    for (const body of bad) {
      const err = await handle(asKeka(body)).catch((e: unknown) => e);
      expect(err, String(body)).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(JSON.stringify((err as { details?: unknown }).details ?? {})).not.toContain('passwd');
    }
    await expect(handle(asKeka(new Uint8Array([0xff, 0xfe, 0xfd])))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('answers 403 for another company, and accepts the host or its first label in any case', async () => {
    const keka = fakeKeka();
    await expect(handle(asKeka(json({ ...good, subDomain: 'rival.keka.com' })), keka)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(handle(asKeka(json({ ...good, subDomain: 'acme.keka.com.evil.test' })), keka)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    for (const sub of ['acme', 'ACME.keka.com', 'acme.keka.com']) {
      expect((await handle(asKeka(json({ ...good, eventType: 'Employee Birthday', subDomain: sub })), keka)).httpStatus).toBe(200);
    }
    expect(keka.calls).toEqual([]);
  });
});

describe('what it answers', () => {
  it('applies an added, an updated and an exited event end to end', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-700', kekaEmployee('K-700', { department: 'Department A', reportsTo: 'K-NOBODY' }));
    const added = await handle(asKeka(json({ ...good, employeeIndentifier: 'K-700' })), keka);
    expect(added).toEqual({ httpStatus: 200, body: { ok: true, status: 'needs_review' } }); // created; the manager is unknown here
    keka.employees.set('K-700', kekaEmployee('K-700', { department: 'Department A' }));
    expect((await handle(asKeka(json({ ...good, employeeIndentifier: 'K-700', eventType: 'employee.updated' })), keka)).body.status).toBe('applied');
    keka.employees.set('K-700', kekaEmployee('K-700', { relieved: true }));
    expect((await handle(asKeka(json({ ...good, employeeIndentifier: 'K-700', eventType: 'employee.exited' })), keka)).body.status).toBe('applied');
    const [p] = await rows<{ status: string }>(`SELECT status FROM person WHERE hr_system_id = 'K-700'`);
    expect(p?.status).toBe('exited');
  });

  it('answers 500 with a generic body when Keka fails, so Keka retries, and the retry applies', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-710', kekaEmployee('K-710', { department: 'Department A' }));
    keka.queue.push({ status: 503 });
    const first = await handle(asKeka(json({ ...good, employeeIndentifier: 'K-710' })), keka);
    expect(first).toEqual({ httpStatus: 500, body: { ok: false, status: 'failed' } });
    const second = await handle(asKeka(json({ ...good, employeeIndentifier: 'K-710' })), keka);
    expect(second.httpStatus).toBe(200);
    const evs = await rows<{ status: string }>(`SELECT status FROM pilot_keka_event WHERE hr_system_id = 'K-710' ORDER BY rowid`);
    expect(evs.map((e) => e.status)).toEqual(['failed', 'applied']);
  });

  it('says it is not configured with a bare 500, and records a failed event that says why', async () => {
    const answer = await handleKekaWebhook(asKeka(json({ ...good, employeeIndentifier: 'K-NC' })), { env: { KEKA_WEBHOOK_KEY: KEY }, context: async () => asSystem(await org.ctx(org.admin)) });
    expect(answer).toEqual({ httpStatus: 500, body: { ok: false, status: 'failed' } });
    const [ev] = await rows<{ status: string; summary: string; details_json: string }>(`SELECT status, summary, details_json FROM pilot_keka_event WHERE hr_system_id = 'K-NC'`);
    expect(ev).toMatchObject({ status: 'failed', summary: "Keka's API credentials are not set on this site." });
    expect(JSON.parse(ev!.details_json)).toEqual({ code: 'keka_not_configured' });
  });

  it('records a 403 from Keka as a refusal about the API key scope and answers 500, so Keka retries', async () => {
    const keka = fakeKeka();
    keka.queue.push({ status: 403 });
    const answer = await handle(asKeka(json({ ...good, employeeIndentifier: 'K-403' })), keka);
    expect(answer).toEqual({ httpStatus: 500, body: { ok: false, status: 'failed' } });
    const [ev] = await rows<{ summary: string; details_json: string }>(`SELECT summary, details_json FROM pilot_keka_event WHERE hr_system_id = 'K-403'`);
    expect(ev!.summary).toBe('Keka refused access: the API key lacks the Employee And Org Information scope.');
    expect(JSON.parse(ev!.details_json)).toMatchObject({ code: 'keka_forbidden', status: 403 });
  });
});
