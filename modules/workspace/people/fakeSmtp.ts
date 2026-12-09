// A scripted SMTP server behind a fake socket, for the tests of the SMTP sender. It speaks as RFC 5321 describes (a
// greeting, multi-line EHLO, STARTTLS, AUTH, DATA ended by a lone dot) and records what the client sent. A test changes
// a reply, or withholds one, to make a step fail. No network is involved. Synthetic addresses only.
import type { SmtpConnect, SmtpSocket } from './smtp.ts';

export interface Sent {
  readonly line: string;
  /** Whether the connection was encrypted when the client sent it. */
  readonly encrypted: boolean;
}

export interface ServerScript {
  /** Replies by verb (`AUTH`, `RCPT`, ...), instead of the usual; `null` means no reply at all. */
  readonly replies?: Readonly<Record<string, string | null>>;
  /** Mechanisms offered once the connection is encrypted. */
  readonly mechanisms?: string;
  /** Offer STARTTLS in the clear (on by default; it is only offered when the connection is not already encrypted). */
  readonly offerStartTls?: boolean;
  /** Hold every reply back this many milliseconds: a slow server that never quite stalls. */
  readonly delayMs?: number;
  /** Send every reply a few bytes at a time, so lines are split across reads. */
  readonly chunk?: number;
}

export class FakeSocket implements SmtpSocket {
  readonly readable: ReadableStream<Uint8Array>;
  readonly writable: WritableStream<Uint8Array>;
  closed = false;
  readonly #server: FakeServer;
  #out: ReadableStreamDefaultController<Uint8Array> | null = null;

  constructor(server: FakeServer, encrypted: boolean) {
    this.#server = server;
    server.encrypted = encrypted;
    this.readable = new ReadableStream({ start: (controller) => void (this.#out = controller) });
    this.writable = new WritableStream({ write: (chunk) => server.receive(this, chunk) });
  }

  push(text: string, chunk: number): void {
    const bytes = new TextEncoder().encode(text);
    if (chunk <= 0) this.#out?.enqueue(bytes);
    else for (let at = 0; at < bytes.length; at += chunk) this.#out?.enqueue(bytes.slice(at, at + chunk));
  }

  startTls(): SmtpSocket {
    this.#server.upgrades += 1;
    const upgraded = new FakeSocket(this.#server, true);
    this.#server.current = upgraded;
    return upgraded;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

export class FakeServer {
  readonly sent: Sent[] = [];
  readonly sockets: FakeSocket[] = [];
  /** The bytes of the message exactly as they arrived between DATA and the final dot, dots still doubled. */
  rawData: string | null = null;
  encrypted = false;
  upgrades = 0;
  current: FakeSocket | null = null;
  connected: { hostname: string; port: number; secureTransport: string } | null = null;
  readonly #script: ServerScript;
  #buffer = '';
  #inData = false;
  #data = '';
  #loginSteps = 0;

  constructor(script: ServerScript = {}) {
    this.#script = script;
  }

  /** The connect port the client is given. */
  readonly connect: SmtpConnect = (address, options) => {
    this.connected = { ...address, secureTransport: options.secureTransport };
    const socket = new FakeSocket(this, options.secureTransport === 'on');
    this.current = socket;
    this.sockets.push(socket);
    socket.push('220 mail.synthetic.example ESMTP ready\r\n', this.#script.chunk ?? 0);
    return socket;
  };

  /** Every socket made, the upgraded ones too, is closed. */
  get everySocketClosed(): boolean {
    return this.sockets.every((socket) => socket.closed) && (this.current?.closed ?? true);
  }

  get verbs(): string[] {
    return this.sent.map((entry) => entry.line.split(/[ :]/)[0] ?? '');
  }

  receive(from: FakeSocket, chunk: Uint8Array): void {
    this.#buffer += new TextDecoder().decode(chunk);
    for (;;) {
      if (this.#inData) {
        const end = this.#buffer.indexOf('\r\n.\r\n');
        if (end < 0) return;
        this.#data = this.#buffer.slice(0, end + 2);
        this.#buffer = this.#buffer.slice(end + 5);
        this.#inData = false;
        this.rawData = this.#data;
        this.#reply(from, 'MESSAGE', '250 2.0.0 queued');
        continue;
      }
      const end = this.#buffer.indexOf('\r\n');
      if (end < 0) return;
      const line = this.#buffer.slice(0, end);
      this.#buffer = this.#buffer.slice(end + 2);
      this.sent.push({ line, encrypted: this.encrypted });
      this.#command(from, line);
    }
  }

  #reply(to: FakeSocket, verb: string, usual: string): void {
    const scripted = this.#script.replies?.[verb];
    const text = scripted === undefined ? usual : scripted;
    if (text === null) return; // the server says nothing
    const send = (): void => {
      try {
        to.push(`${text.split('\n').join('\r\n')}\r\n`, this.#script.chunk ?? 0);
      } catch {
        // the client has hung up
      }
    };
    if (this.#script.delayMs === undefined) send();
    else setTimeout(send, this.#script.delayMs);
  }

  #command(from: FakeSocket, line: string): void {
    const verb = line.split(/[ :]/)[0]?.toUpperCase() ?? '';
    // the reply goes to the socket the client now uses, which is the upgraded one after STARTTLS
    const to = this.current ?? from;
    switch (verb) {
      case 'EHLO': {
        const lines = ['250-mail.synthetic.example greets you', '250-PIPELINING'];
        if (!this.encrypted && this.#script.offerStartTls !== false) lines.push('250-STARTTLS');
        if (this.encrypted) lines.push(`250-AUTH ${this.#script.mechanisms ?? 'PLAIN LOGIN'}`);
        lines.push('250 8BITMIME');
        return this.#reply(to, 'EHLO', lines.join('\n'));
      }
      case 'STARTTLS':
        return this.#reply(to, 'STARTTLS', '220 2.0.0 Ready to start TLS');
      case 'AUTH': {
        if (line.toUpperCase() === 'AUTH LOGIN') return this.#reply(to, 'AUTH', '334 VXNlcm5hbWU6');
        return this.#reply(to, 'AUTH', '235 2.7.0 Accepted');
      }
      case 'MAIL':
        return this.#reply(to, 'MAIL', '250 2.1.0 Ok');
      case 'RCPT':
        return this.#reply(to, 'RCPT', '250 2.1.5 Ok');
      case 'DATA':
        this.#inData = true;
        return this.#reply(to, 'DATA', '354 End data with <CR><LF>.<CR><LF>');
      case 'QUIT':
        return this.#reply(to, 'QUIT', '221 2.0.0 Bye');
      default:
        // the two lines of AUTH LOGIN (the user name, then the password) are answered by their position
        return this.#reply(to, 'AUTH', this.sent.filter((entry) => entry.line === 'AUTH LOGIN').length > 0 && this.#loginSteps++ === 0 ? '334 UGFzc3dvcmQ6' : '235 2.7.0 Accepted');
    }
  }

}
