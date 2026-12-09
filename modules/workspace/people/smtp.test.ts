// The SMTP sender, against a scripted server behind a fake socket (fakeSmtp.ts): the conversation on 465 and on 587 with
// STARTTLS, AUTH LOGIN, a refused login, a refused recipient, a server that goes quiet, dot-stuffing, replies split and
// joined, and the password staying out of every error and every log line. No network is used. Whether a real provider
// accepts the conversation is UNVERIFIED.
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeServer } from './fakeSmtp.ts';
import { invitationEmail } from './invitationEmail.ts';
import { deliverVia, mailSenderFrom } from './mail.ts';
import { base64Text } from './mime.ts';
import { deliverOverSmtp, SmtpError, type SmtpConfig, smtpConfigFrom, smtpMailSender, takeReply } from './smtp.ts';

const PASSWORD = 'correct-horse-battery-staple';
const USER = 'noreply@synthetic.example';
const config = (port: 465 | 587): SmtpConfig => ({
  host: 'smtp.synthetic.example',
  port,
  username: USER,
  password: PASSWORD,
  from: { name: 'Performance', address: USER },
});
const email = invitationEmail({ appOrigin: 'https://app.synthetic.example', orgName: 'Synthetic', invitedBy: 'Admin Person' });
const message = { to: 'tech.engineer.a@synthetic.example', ...email, date: '2026-12-10T09:30:00.000Z' };

const run = (server: FakeServer, port: 465 | 587 = 465, stepTimeoutMs = 2000, totalTimeoutMs = 10_000) =>
  smtpMailSender(config(port), new Budget(REQUEST_LIMITS), { connect: server.connect, stepTimeoutMs, totalTimeoutMs });

/** The message as the server received it, with the dots un-doubled as the receiving server does. */
const received = (server: FakeServer): string => (server.rawData ?? '').replace(/\r\n\.\./g, '\r\n.').replace(/^\.\./, '.');
const unfold = (text: string): string => text.replace(/=\r\n/g, '');
const decodeQp = (text: string): string => {
  return new TextDecoder().decode(Uint8Array.from(unfold(text).replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), (c) => c.charCodeAt(0)));
};

const logged: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  logged.length = 0;
});
const captureLogs = (): void => {
  for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
};

describe('on port 465 (encrypted from the first byte)', () => {
  it('says hello, authenticates with PLAIN, sends one multipart message, says goodbye, and closes the socket', async () => {
    captureLogs();
    const server = new FakeServer();
    expect(await run(server).send(message)).toBe(true);

    expect(server.connected).toEqual({ hostname: 'smtp.synthetic.example', port: 465, secureTransport: 'on' });
    expect(server.sent.map((s) => s.line)).toEqual([
      'EHLO synthetic.example',
      `AUTH PLAIN ${base64Text(`\0${USER}\0${PASSWORD}`)}`,
      `MAIL FROM:<${USER}>`,
      'RCPT TO:<tech.engineer.a@synthetic.example>',
      'DATA',
      'QUIT',
    ]);
    expect(server.sent.every((s) => s.encrypted)).toBe(true);
    expect(server.everySocketClosed).toBe(true);
    expect(logged.join('\n')).not.toContain(PASSWORD);

    const text = received(server);
    expect(text).toMatch(/^From: Performance <noreply@synthetic\.example>\r\n/);
    expect(text).toContain('\r\nTo: tech.engineer.a@synthetic.example\r\n');
    expect(text).toContain('\r\nSubject: You\'re invited to the Synthetic performance workspace\r\n');
    expect(text).toContain('\r\nDate: Thu, 10 Dec 2026 09:30:00 +0000\r\n');
    expect(text).toMatch(/\r\nMessage-ID: <[0-9a-f-]+@synthetic\.example>\r\n/);
    expect(text).toContain('\r\nMIME-Version: 1.0\r\n');
    expect(text).toMatch(/\r\nContent-Type: multipart\/alternative; boundary="[^"]+"\r\n/);
    expect(text).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(text).toContain('Content-Type: text/html; charset="UTF-8"');
    expect(text.endsWith('--\r\n')).toBe(true);
    // every line is CRLF, and the parts decode to the text and the HTML that were given
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const parts = text.split(/--=_pms_[0-9a-f]+/);
    const bodyOf = (part: string | undefined): string => (part ?? '').split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
    expect(decodeQp(bodyOf(parts[1]))).toBe(email.text.replace(/\n/g, '\r\n'));
    expect(decodeQp(bodyOf(parts[2]))).toBe(email.html.replace(/\n/g, '\r\n'));
  });

  it('encodes a subject and a sender name that are not ASCII, and keeps every line short', async () => {
    const server = new FakeServer();
    const sender = smtpMailSender({ ...config(465), from: { name: 'Ünïcode Name', address: USER } }, new Budget(REQUEST_LIMITS), { connect: server.connect, stepTimeoutMs: 2000 });
    await sender.send({ ...message, subject: 'Willkommen: Ihre Einladung für das Leistungs-Portal' });
    const text = received(server);
    expect(text).toMatch(/^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <noreply@synthetic\.example>\r\n/);
    expect(text).toMatch(/\r\nSubject: =\?UTF-8\?B\?/);
    for (const line of text.split('\r\n')) expect(line.length).toBeLessThanOrEqual(78);
  });
});

describe('on port 587 (STARTTLS)', () => {
  it('upgrades before it says anything secret, and says hello again after', async () => {
    const server = new FakeServer();
    expect(await run(server, 587).send(message)).toBe(true);

    expect(server.connected).toEqual({ hostname: 'smtp.synthetic.example', port: 587, secureTransport: 'starttls' });
    expect(server.upgrades).toBe(1);
    expect(server.verbs).toEqual(['EHLO', 'STARTTLS', 'EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
    // nothing but EHLO and STARTTLS went in the clear
    expect(server.sent.filter((s) => !s.encrypted).map((s) => s.line.split(' ')[0])).toEqual(['EHLO', 'STARTTLS']);
    expect(server.sent.filter((s) => !s.encrypted).map((s) => s.line).join('\n')).not.toContain(PASSWORD);
    expect(server.everySocketClosed).toBe(true);
  });

  it('refuses a server that does not offer STARTTLS, and sends nothing secret', async () => {
    const server = new FakeServer({ offerStartTls: false });
    const result = await deliverVia(run(server, 587), message);
    expect(result).toEqual({ ok: false, step: 'starttls', code: null });
    expect(server.verbs).toEqual(['EHLO']);
    expect(server.everySocketClosed).toBe(true);
  });

  it('fails with the reply code when the server refuses STARTTLS', async () => {
    const server = new FakeServer({ replies: { STARTTLS: '454 4.7.0 TLS not available' } });
    expect(await deliverVia(run(server, 587), message)).toEqual({ ok: false, step: 'starttls', code: 454 });
    expect(server.upgrades).toBe(0);
    expect(server.everySocketClosed).toBe(true);
  });
});

describe('authentication', () => {
  it('uses AUTH LOGIN when that is all the server offers', async () => {
    const server = new FakeServer({ mechanisms: 'LOGIN' });
    expect(await run(server).send(message)).toBe(true);
    expect(server.sent.slice(1, 4).map((s) => s.line)).toEqual(['AUTH LOGIN', base64Text(USER), base64Text(PASSWORD)]);
  });

  it('fails without sending anything when no method it knows is offered', async () => {
    const server = new FakeServer({ mechanisms: 'XOAUTH2' });
    expect(await deliverVia(run(server), message)).toEqual({ ok: false, step: 'auth', code: null });
    expect(server.verbs).toEqual(['EHLO']);
  });

  it('reports a refused login by its code, sends no message, and never repeats the password', async () => {
    captureLogs();
    const server = new FakeServer({ replies: { AUTH: `535 5.7.8 Username and Password not accepted ${PASSWORD} ${USER}` } });
    const result = await deliverVia(run(server), message);
    expect(result).toEqual({ ok: false, step: 'auth', code: 535 });
    expect(server.verbs).toEqual(['EHLO', 'AUTH']);
    expect(server.everySocketClosed).toBe(true);
    const output = logged.join('\n');
    expect(output).toContain('people.mail_failed');
    expect(output).toContain('535');
    for (const secret of [PASSWORD, base64Text(PASSWORD), base64Text(`\0${USER}\0${PASSWORD}`), USER, message.to]) expect(output).not.toContain(secret);
  });

  it('throws an error that carries the code and never the password or the server\'s words', async () => {
    const server = new FakeServer({ replies: { AUTH: `535 5.7.8 nope ${PASSWORD}` } });
    const error = await deliverOverSmtp(config(465), { from: USER, to: message.to, data: 'x\r\n' }, { connect: server.connect, stepTimeoutMs: 2000 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SmtpError);
    expect((error as SmtpError).code).toBe(535);
    expect((error as SmtpError).message).toBe('SMTP auth failed with reply 535');
    expect(JSON.stringify(error) + String(error) + ((error as Error).stack ?? '')).not.toContain(PASSWORD);
  });
});

describe('refusals and silence', () => {
  it('reports a refused recipient by its code', async () => {
    const server = new FakeServer({ replies: { RCPT: '550 5.1.1 No such user here' } });
    expect(await deliverVia(run(server), message)).toEqual({ ok: false, step: 'recipient', code: 550 });
    expect(server.verbs).toEqual(['EHLO', 'AUTH', 'MAIL', 'RCPT']);
    expect(server.everySocketClosed).toBe(true);
  });

  it.each([
    ['sender', 'MAIL', 553],
    ['data', 'DATA', 554],
    ['message', 'MESSAGE', 552],
  ])('reports a refused %s by its code', async (step, verb, code) => {
    const server = new FakeServer({ replies: { [verb]: `${code} refused` } });
    expect(await deliverVia(run(server), message)).toEqual({ ok: false, step, code });
    expect(server.everySocketClosed).toBe(true);
  });

  it('reports a refusal of hello by its code', async () => {
    const busy = new FakeServer({ replies: { EHLO: '421 4.3.2 Service not available' } });
    expect(await deliverVia(run(busy), message)).toEqual({ ok: false, step: 'hello', code: 421 });
  });

  it('gives up on a server that never answers, with no code, and closes the socket', async () => {
    const server = new FakeServer({ replies: { EHLO: null } });
    const started = Date.now();
    expect(await deliverVia(run(server, 465, 40), message)).toEqual({ ok: false, step: 'hello', code: null });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(server.everySocketClosed).toBe(true);
  });

  it('gives up on a server that goes quiet after the message, and on a connection that cannot be made', async () => {
    const quiet = new FakeServer({ replies: { MESSAGE: null } });
    expect(await deliverVia(run(quiet, 465, 40), message)).toEqual({ ok: false, step: 'message', code: null });
    expect(quiet.everySocketClosed).toBe(true);

    const refused = smtpMailSender(config(465), new Budget(REQUEST_LIMITS), {
      connect: () => {
        throw new Error('connection refused');
      },
      stepTimeoutMs: 40,
    });
    expect(await deliverVia(refused, message)).toEqual({ ok: false, step: 'connect', code: null });
    expect(await refused.send(message)).toBe(false);
  });

  it('gives up on the whole conversation when a slow server answers every step in time but takes too long overall', async () => {
    const server = new FakeServer({ delayMs: 40 });
    const started = Date.now();
    expect(await deliverVia(run(server, 465, 1000, 150), message)).toEqual({ ok: false, step: 'deadline', code: null });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(server.everySocketClosed).toBe(true);
  });

  it('counts a message the server accepted as sent even if the goodbye outlasts the overall limit', async () => {
    const server = new FakeServer({ replies: { QUIT: null } });
    expect(await run(server, 465, 5000, 200).send(message)).toBe(true);
    expect(server.everySocketClosed).toBe(true);
  });

  it('does not count a failed goodbye as a failed send', async () => {
    const server = new FakeServer({ replies: { QUIT: '500 what' } });
    expect(await run(server).send(message)).toBe(true);
  });

  it('refuses an address with a line break before it connects', async () => {
    const server = new FakeServer();
    const result = await deliverVia(run(server), { ...message, to: 'a@synthetic.example\r\nBcc: b@synthetic.example' });
    expect(result).toEqual({ ok: false, step: 'recipient', code: null });
    expect(server.connected).toBeNull();
  });
});

describe('the data', () => {
  it('doubles a dot at the start of a line, so a line of one dot cannot end the message early', async () => {
    const server = new FakeServer();
    const text = 'First line\n.starts with a dot\n.\n..two dots\nlast';
    expect(await run(server).send({ ...message, text, html: undefined as never })).toBe(true);
    const raw = server.rawData ?? '';
    // the raw bytes have every leading dot doubled; a lone dot line would have ended the data at once
    expect(raw).toContain('\r\n..starts with a dot\r\n');
    expect(raw).toContain('\r\n..\r\n');
    expect(raw).toContain('\r\n...two dots\r\n');
    expect(decodeQp(received(server).split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''))).toBe(text.replace(/\n/g, '\r\n'));
    expect(server.verbs.at(-1)).toBe('QUIT'); // the exchange went on past DATA
  });
});

describe('replies read in pieces', () => {
  it('reads multi-line replies that arrive a byte at a time', async () => {
    const server = new FakeServer({ chunk: 1 });
    expect(await run(server, 587).send(message)).toBe(true);
    expect(server.verbs).toEqual(['EHLO', 'STARTTLS', 'EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
  });

  it('takes one reply at a time from a buffer that holds two, or half of one', () => {
    expect(takeReply('250-first\r\n250 second\r\n354 next\r\n', 'x')).toEqual({ reply: { code: 250, lines: ['first', 'second'] }, rest: '354 next\r\n' });
    expect(takeReply('250-first\r\n250', 'x')).toBeNull();
    expect(takeReply('250 ok', 'x')).toBeNull();
    expect(takeReply('220\r\n', 'x')?.reply).toEqual({ code: 220, lines: [''] });
    expect(() => takeReply('hello\r\n', 'x')).toThrow(SmtpError);
  });
});

describe('the configuration', () => {
  const ENV = { SMTP_HOST: 'smtp.synthetic.example', SMTP_PORT: '465', SMTP_USERNAME: USER, SMTP_PASSWORD: PASSWORD, MAIL_FROM: `Performance <${USER}>` };

  it('exists only when every binding is set and well formed', () => {
    expect(smtpConfigFrom(ENV)).toEqual({ host: 'smtp.synthetic.example', port: 465, username: USER, password: PASSWORD, from: { name: 'Performance', address: USER } });
    expect(smtpConfigFrom({ ...ENV, SMTP_PORT: 587 })?.port).toBe(587);
    for (const key of Object.keys(ENV)) expect(smtpConfigFrom({ ...ENV, [key]: undefined }), key).toBeNull();
    expect(smtpConfigFrom({ ...ENV, SMTP_PORT: '25' })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, SMTP_PORT: 'abc' })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, SMTP_HOST: 'not a host' })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, MAIL_FROM: 'Performance noreply' })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, MAIL_FROM: `A <${USER}>\r\nBcc: x@synthetic.example` })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, SMTP_PASSWORD: '<set by the deploy>' })).toBeNull();
    expect(smtpConfigFrom({ ...ENV, MAIL_FROM: USER })?.from).toEqual({ name: null, address: USER });
  });

  it('is chosen before the mail API, which is chosen before none', () => {
    const api = { GMAIL_SENDER: 'workspace.sender@synthetic.example', GMAIL_REFRESH_TOKEN: 't', OIDC_CLIENT_ID: 'i', OIDC_CLIENT_SECRET: 's' };
    const budget = new Budget(REQUEST_LIMITS);
    expect(mailSenderFrom({}, budget)).toBeNull();
    expect(mailSenderFrom({ ...ENV, SMTP_HOST: undefined }, budget)).toBeNull(); // a half-set SMTP is not a sender
    expect(mailSenderFrom(api, budget)).not.toBeNull();
    expect(mailSenderFrom(ENV, budget)).not.toBeNull();
    // with both set, SMTP is the one that connects: it asks for a socket, where the mail API would ask the network
    const both = mailSenderFrom({ ...api, ...ENV }, budget);
    expect(both?.deliver).toBeDefined();
  });
});
