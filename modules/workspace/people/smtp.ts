// Sending mail over SMTP, with the Worker's outbound TCP sockets and no library: a small client that reads every reply
// (multi-line ones, and several in one chunk, or one in several), checks every code, and gives up on any step that takes
// too long. Port 465 starts encrypted; port 587 starts in the clear, then upgrades with STARTTLS before anything secret
// is sent. Authentication is AUTH PLAIN, or AUTH LOGIN when that is all the server offers.
//
// An error carries the step and the reply code, and nothing else the server said (free text can echo an address) and
// never the password: `SmtpError.message` is built from the step, the code and a fixed reason only.
//
// The socket is a port (`SmtpConnect`), so the tests script a server's replies. The real one loads `cloudflare:sockets`
// when it is first used: a socket must be made inside a request, and the module is only there in the Worker.
//
// NOT VERIFIED AGAINST A REAL SERVER: the tests prove the conversation as RFC 5321 describes it, not that a given
// provider accepts it.
import { log } from '@pms/platform/log';
import type { Budget } from '@pms/platform/quota';
import { uuid } from '@pms/platform/ids';
import type { MailMessage, MailResult, MailSender } from './mailTypes.ts';
import { base64Text, buildMessage, dotStuff, isAddress, type Mailbox, parseMailbox } from './mime.ts';

/** The two sockets' ends the client uses; a Worker `Socket` has all of them. */
export interface SmtpSocket {
  readonly readable: ReadableStream<Uint8Array>;
  readonly writable: WritableStream<Uint8Array>;
  /** Resolves when the connection is made; rejects when it cannot be. */
  readonly opened?: Promise<unknown>;
  /** The same connection, upgraded to TLS. The streams of this socket must be released first. */
  startTls(): SmtpSocket;
  close(): Promise<void>;
}

export type SmtpConnect = (address: { hostname: string; port: number }, options: { secureTransport: 'on' | 'starttls' }) => SmtpSocket | Promise<SmtpSocket>;

/** The Worker's connect: `cloudflare:sockets`, loaded on first use because only the Worker has the module. */
export const workerConnect: SmtpConnect = async (address, options) => {
  const { connect } = await import('cloudflare:sockets');
  return connect(address, { secureTransport: options.secureTransport, allowHalfOpen: false }) as unknown as SmtpSocket;
};

export interface SmtpConfig {
  readonly host: string;
  /** 465 (TLS from the first byte) or 587 (STARTTLS). */
  readonly port: 465 | 587;
  readonly username: string;
  readonly password: string;
  readonly from: Mailbox;
}

const present = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && !value.startsWith('<');
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

/** The configuration from the Worker's bindings, or null unless every one is set and well formed (a placeholder counts as unset). */
export function smtpConfigFrom(env: Readonly<Record<string, unknown>>): SmtpConfig | null {
  const { SMTP_HOST: host, SMTP_PORT: port, SMTP_USERNAME: username, SMTP_PASSWORD: password, MAIL_FROM: mailFrom } = env;
  if (!present(host) || !present(username) || !present(password) || !present(mailFrom)) return null;
  const portNumber = Number(typeof port === 'number' ? port : typeof port === 'string' ? port.trim() : Number.NaN);
  if (portNumber !== 465 && portNumber !== 587) return null;
  const from = parseMailbox(mailFrom);
  if (from === null || !HOSTNAME.test(host.trim()) || /[\r\n\0]/.test(username)) return null;
  return { host: host.trim(), port: portNumber, username: username.trim(), password: password.trim(), from };
}

/** A failed send: which step, and the server's reply code (null when there was no reply: a timeout, a closed connection). */
export class SmtpError extends Error {
  readonly step: string;
  readonly code: number | null;
  constructor(step: string, code: number | null, reason?: string) {
    super(`SMTP ${step} failed${code === null ? '' : ` with reply ${code}`}${reason === undefined ? '' : ` (${reason})`}`);
    this.name = 'SmtpError';
    this.step = step;
    this.code = code;
  }
}

export interface SmtpOptions {
  readonly connect: SmtpConnect;
  /** Each step, including the connection and the close, has this long. */
  readonly stepTimeoutMs: number;
  /** The whole conversation has this long (`SMTP_TOTAL_TIMEOUT_MS` when left out). */
  readonly totalTimeoutMs?: number;
}

export const SMTP_STEP_TIMEOUT_MS = 10_000;
/** The whole conversation, however many steps it takes: a stalled server fails the send, it never hangs the request. */
export const SMTP_TOTAL_TIMEOUT_MS = 30_000;
/**
 * The longest one `deliverOverSmtp` with these defaults can take: the whole conversation, then the close (the channel's reader, writer and
 * socket, and the connection and its upgrade on 587: five steps at most). A caller that leases work around a send (the pilot's outbox) sizes
 * its lease from this.
 */
export const SMTP_WORST_CASE_MS = SMTP_TOTAL_TIMEOUT_MS + 5 * SMTP_STEP_TIMEOUT_MS;

/** The promise's value, or a timeout error for `step` after `ms`. The timer never outlives the promise. */
function within<T>(promise: Promise<T>, ms: number, step: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SmtpError(step, null, 'timed out')), ms);
  });
  const settled = promise.catch((error: unknown) => {
    throw error instanceof SmtpError ? error : new SmtpError(step, null, 'network error');
  });
  return Promise.race([settled, timeout]).finally(() => clearTimeout(timer ?? null));
}

interface Reply {
  readonly code: number;
  readonly lines: readonly string[];
}

const BUFFER_MAX = 65_536;

/** One complete reply from the front of `buffer` (a multi-line reply is complete at its last line), and what is left. */
export function takeReply(buffer: string, step: string): { reply: Reply; rest: string } | null {
  const lines: string[] = [];
  let from = 0;
  for (;;) {
    const end = buffer.indexOf('\n', from);
    if (end < 0) return null;
    const line = buffer.slice(from, end).replace(/\r$/, '');
    from = end + 1;
    const parsed = /^(\d{3})(?:([ -])(.*))?$/.exec(line);
    if (parsed === null) throw new SmtpError(step, null, 'unreadable reply');
    lines.push(parsed[3] ?? '');
    if (parsed[2] !== '-') return { reply: { code: Number(parsed[1]), lines }, rest: buffer.slice(from) };
  }
}

/** The two ends of one socket, with the bytes read and not yet used. */
class Channel {
  readonly socket: SmtpSocket;
  readonly #reader: ReadableStreamDefaultReader<Uint8Array>;
  readonly #writer: WritableStreamDefaultWriter<Uint8Array>;
  readonly #decoder = new TextDecoder();
  readonly #encoder = new TextEncoder();
  readonly #ms: number;
  #buffer = '';

  constructor(socket: SmtpSocket, ms: number) {
    this.socket = socket;
    this.#ms = ms;
    this.#reader = socket.readable.getReader();
    this.#writer = socket.writable.getWriter();
  }

  /** The next reply. */
  async read(step: string): Promise<Reply> {
    for (;;) {
      const taken = takeReply(this.#buffer, step);
      if (taken !== null) {
        this.#buffer = taken.rest;
        return taken.reply;
      }
      if (this.#buffer.length > BUFFER_MAX) throw new SmtpError(step, null, 'reply too long');
      const chunk = await within(this.#reader.read(), this.#ms, step);
      if (chunk.done) throw new SmtpError(step, null, 'connection closed');
      this.#buffer += this.#decoder.decode(chunk.value, { stream: true });
    }
  }

  /** Sends text exactly as given. */
  async write(text: string, step: string): Promise<void> {
    await within(this.#writer.write(this.#encoder.encode(text)), this.#ms, step);
  }

  /** Sends a command line and returns the reply, which must have one of `codes`. */
  async command(line: string, step: string, codes: readonly number[]): Promise<Reply> {
    await this.write(`${line}\r\n`, step);
    return this.expect(step, codes);
  }

  async expect(step: string, codes: readonly number[]): Promise<Reply> {
    const reply = await this.read(step);
    if (!codes.includes(reply.code)) throw new SmtpError(step, reply.code);
    return reply;
  }

  /** Lets go of both streams, so the socket can be upgraded. Anything read ahead would be a protocol error. */
  release(): void {
    this.#reader.releaseLock();
    this.#writer.releaseLock();
  }

  /** Closes the connection, however it stands. Never throws, never waits longer than a step. */
  async close(): Promise<void> {
    const quietly = (action: () => Promise<unknown>): Promise<unknown> => within(Promise.resolve().then(action), this.#ms, 'close').catch(() => undefined);
    await quietly(() => this.#reader.cancel());
    await quietly(() => this.#writer.abort());
    await quietly(() => this.socket.close());
  }
}

const capabilitiesOf = (reply: Reply): readonly string[] => reply.lines.slice(1).map((line) => line.trim().toUpperCase());

/** Says which of the AUTH mechanisms the server offered. */
function mechanisms(capabilities: readonly string[]): readonly string[] {
  return capabilities.filter((line) => line.startsWith('AUTH ') || line.startsWith('AUTH=')).flatMap((line) => line.slice(5).split(/\s+/));
}

export interface Envelope {
  readonly from: string;
  readonly to: string;
  /** The message with CRLF line endings, 7-bit. */
  readonly data: string;
}

/**
 * One whole conversation: connect, greeting, EHLO, STARTTLS on 587, AUTH, MAIL FROM, RCPT TO, DATA, QUIT. Throws
 * `SmtpError` at the first step the server refuses or does not answer in time. The socket is closed on every path.
 */
export async function deliverOverSmtp(config: SmtpConfig, envelope: Envelope, options: SmtpOptions): Promise<void> {
  const ms = options.stepTimeoutMs;
  let channel: Channel | null = null;
  let accepted = false; // the server has said yes to the message: from here on nothing can make the send a failure
  const opened: SmtpSocket[] = []; // the connection and, on 587, its upgraded form: both are closed
  const domain = config.from.address.split('@')[1] ?? 'localhost';

  const converse = async (): Promise<void> => {
    const socket = await within(Promise.resolve(options.connect({ hostname: config.host, port: config.port }, { secureTransport: config.port === 465 ? 'on' : 'starttls' })), ms, 'connect');
    opened.push(socket);
    if (socket.opened !== undefined) await within(socket.opened, ms, 'connect');
    channel = new Channel(socket, ms);

    await channel.expect('greeting', [220]);
    let hello = await channel.command(`EHLO ${domain}`, 'hello', [250]);

    if (config.port === 587) {
      // Nothing secret is sent before the upgrade; a server that does not offer it is refused, not trusted.
      if (!capabilitiesOf(hello).includes('STARTTLS')) throw new SmtpError('starttls', null, 'not offered');
      await channel.command('STARTTLS', 'starttls', [220]);
      channel.release();
      const upgraded = channel.socket.startTls();
      opened.push(upgraded);
      channel = new Channel(upgraded, ms);
      hello = await channel.command(`EHLO ${domain}`, 'hello', [250]);
    }

    const offered = mechanisms(capabilitiesOf(hello));
    if (offered.includes('PLAIN')) {
      await channel.command(`AUTH PLAIN ${base64Text(`\0${config.username}\0${config.password}`)}`, 'auth', [235]);
    } else if (offered.includes('LOGIN')) {
      await channel.command('AUTH LOGIN', 'auth', [334]);
      await channel.command(base64Text(config.username), 'auth', [334]);
      await channel.command(base64Text(config.password), 'auth', [235]);
    } else {
      throw new SmtpError('auth', null, 'no usable method offered');
    }

    await channel.command(`MAIL FROM:<${envelope.from}>`, 'sender', [250]);
    await channel.command(`RCPT TO:<${envelope.to}>`, 'recipient', [250, 251]);
    await channel.command('DATA', 'data', [354]);
    await channel.write(`${dotStuff(envelope.data)}${envelope.data.endsWith('\r\n') ? '' : '\r\n'}.\r\n`, 'message');
    await channel.expect('message', [250]);
    accepted = true;

    // The message is accepted: a failure to say goodbye is not a failure to send.
    await channel.command('QUIT', 'quit', [221]).catch(() => undefined);
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve, reject) => {
    timer = setTimeout(() => (accepted ? resolve() : reject(new SmtpError('deadline', null, 'took too long'))), options.totalTimeoutMs ?? SMTP_TOTAL_TIMEOUT_MS);
  });
  try {
    await Promise.race([converse(), deadline]);
  } catch (error) {
    throw error instanceof SmtpError ? error : new SmtpError('connect', null, 'network error');
  } finally {
    clearTimeout(timer ?? null);
    const last = channel as Channel | null;
    if (last !== null) await last.close();
    for (const each of opened) await within(Promise.resolve().then(() => each.close()), ms, 'close').catch(() => undefined);
  }
}

/** The message as the sender builds it. Anything that could add a header or break the envelope is refused here. */
export function messageFor(config: SmtpConfig, message: MailMessage): Envelope {
  if (!isAddress(message.to)) throw new SmtpError('recipient', null, 'not an address');
  const domain = config.from.address.split('@')[1] ?? 'localhost';
  const data = buildMessage({
    from: config.from,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    date: message.date ?? null,
    messageId: `${uuid()}@${domain}`,
    boundary: `=_pms_${uuid().replaceAll('-', '').slice(0, 20)}`,
  });
  return { from: config.from.address, to: message.to, data };
}

/** The SMTP implementation of the port. `budget` counts the connection as one subrequest. */
export function smtpMailSender(config: SmtpConfig, budget: Budget, options: SmtpOptions = { connect: workerConnect, stepTimeoutMs: SMTP_STEP_TIMEOUT_MS }): MailSender {
  const deliver = async (message: MailMessage): Promise<MailResult> => {
    try {
      budget.countSubrequest();
      await deliverOverSmtp(config, messageFor(config, message), options);
      return { ok: true };
    } catch (error) {
      const failure = error instanceof SmtpError ? { step: error.step, code: error.code } : { step: 'connect', code: null };
      // The step and the code only: never an address, the password or what the server said.
      log.warn('people.mail_failed', { transport: 'smtp', step: failure.step, code: failure.code });
      return { ok: false, ...failure };
    }
  };
  return { send: async (message) => (await deliver(message)).ok, deliver };
}
