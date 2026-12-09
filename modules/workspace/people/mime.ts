// The parts of an email message that are easy to get wrong: addresses, header text with characters outside ASCII
// (RFC 2047), the Date header (RFC 5322), quoted-printable bodies (RFC 2045) and the multipart/alternative container.
// Everything here is pure, so the tests read what it makes. The output is 7-bit ASCII with CRLF line endings, which is
// what an SMTP DATA command may carry without a further transfer encoding.
const ENCODER = new TextEncoder();

/** A mailbox: an address with an optional display name. */
export interface Mailbox {
  readonly name: string | null;
  readonly address: string;
}

const ADDRESS = /^[^\s@<>"(),:;\\[\]]+@[^\s@<>"(),:;\\[\]]+\.[^\s@<>"(),:;\\[\]]+$/;

/** True for a plain address: one `@`, no spaces, quotes, brackets or line breaks. */
export const isAddress = (value: string): boolean => ADDRESS.test(value) && value.length <= 254;

/** `Performance <noreply@domain>` or a bare address, read into its parts; null when it is neither, or holds a line break. */
export function parseMailbox(value: string): Mailbox | null {
  if (/[\r\n\0]/.test(value)) return null;
  const trimmed = value.trim();
  const named = /^(.*)<([^<>]+)>$/.exec(trimmed);
  if (named === null) return isAddress(trimmed) ? { name: null, address: trimmed } : null;
  const address = (named[2] ?? '').trim();
  if (!isAddress(address)) return null;
  const name = (named[1] ?? '').trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1').trim();
  return { name: name === '' ? null : name, address };
}

/** A header value holds one line: a line break in one would let a value add headers of its own. */
const oneLine = (value: string): string => value.replace(/[\r\n\0]+/g, ' ').trim();

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Text as UTF-8 base64, the form AUTH and encoded words use. */
export const base64Text = (text: string): string => base64(ENCODER.encode(text));

const ASCII = /^[\x20-\x7E]*$/;

/**
 * Header text as one or more RFC 2047 encoded words when it holds anything outside ASCII; as it is otherwise. Each word
 * is at most 75 characters and ends on a character boundary, and words are joined by a folded line break.
 */
export function encodeHeaderText(text: string): string {
  const value = oneLine(text);
  if (ASCII.test(value)) return value;
  const words: string[] = [];
  let chunk = '';
  for (const char of value) {
    // 36 bytes of UTF-8 are 48 characters of base64, and "=?UTF-8?B?" and "?=" are 12 more: 60, so a header line stays under 78 with its name
    if (ENCODER.encode(chunk + char).length > 36) {
      words.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk !== '') words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${base64Text(word)}?=`).join('\r\n ');
}

/** A mailbox as a header value: the name quoted or encoded as its characters need, then the address in angle brackets. */
export function formatMailbox(box: Mailbox): string {
  if (box.name === null) return box.address;
  const name = oneLine(box.name);
  if (name === '') return box.address;
  if (!ASCII.test(name)) return `${encodeHeaderText(name)} <${box.address}>`;
  if (/^[A-Za-z0-9 !#$%&'*+\-/=?^_`{|}~]+$/.test(name)) return `${name} <${box.address}>`;
  return `"${name.replace(/[\\"]/g, '\\$&')}" <${box.address}>`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** An instant (`2026-12-10T09:30:00.000Z`) as an RFC 5322 date, `Thu, 10 Dec 2026 09:30:00 +0000`. Null when it is not one. */
export function rfc5322Date(instant: string): string | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?Z$/.exec(instant);
  if (parts === null) return null;
  const [year, month, day, hour, minute, second] = parts.slice(1).map(Number) as [number, number, number, number, number, number];
  const days = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const weekday = DAYS[(((days + 4) % 7) + 7) % 7]; // 1970-01-01 was a Thursday
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${weekday}, ${day} ${MONTHS[month - 1]} ${year} ${two(hour)}:${two(minute)}:${two(second)} +0000`;
}

const hex = (byte: number): string => `=${byte.toString(16).toUpperCase().padStart(2, '0')}`;

/**
 * Quoted-printable, as RFC 2045 §6.7 has it: lines of at most 76 characters with soft breaks, any line ending in the
 * input becomes a CRLF, a space at the end of a line is encoded, and non-ASCII text goes out as its UTF-8 bytes.
 */
export function quotedPrintable(text: string): string {
  const lines: string[] = [];
  for (const source of text.split(/\r\n|\r|\n/)) {
    const bytes = ENCODER.encode(source);
    const tokens = [...bytes].map((byte, index) => {
      if (byte === 0x20 || byte === 0x09) return index === bytes.length - 1 ? hex(byte) : String.fromCharCode(byte);
      return byte >= 33 && byte <= 126 && byte !== 61 ? String.fromCharCode(byte) : hex(byte);
    });
    let line = '';
    tokens.forEach((token, index) => {
      // a soft break takes one character, so a line holds 75 before another token and 76 when this is the last one
      if (line.length + token.length > (index === tokens.length - 1 ? 76 : 75)) {
        lines.push(`${line}=`);
        line = '';
      }
      line += token;
    });
    lines.push(line);
  }
  return lines.join('\r\n');
}

export interface MessageInput {
  readonly from: Mailbox;
  readonly to: string;
  readonly subject: string;
  /** The plain-text part. */
  readonly text: string;
  /** The HTML part; the message is plain text alone without it. */
  readonly html?: string | undefined;
  /** The instant the message was made (the request's `now`); the Date header is set from it. */
  readonly date: string | null;
  /** Unique per message; the part after `@` is the sender's domain. */
  readonly messageId: string;
  /** A string that appears in no part. */
  readonly boundary: string;
}

/**
 * The whole message, headers then body, with CRLF line endings and a final CRLF: multipart/alternative with a text part
 * first and an HTML part second (a client shows the last part it can), or a single text part when there is no HTML.
 */
export function buildMessage(input: MessageInput): string {
  const date = input.date === null ? null : rfc5322Date(input.date);
  const headers = [
    `From: ${formatMailbox(input.from)}`,
    `To: ${input.to}`,
    `Subject: ${encodeHeaderText(input.subject)}`,
    ...(date === null ? [] : [`Date: ${date}`]),
    `Message-ID: <${input.messageId}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
  ];
  const part = (type: string, body: string): string[] => [`Content-Type: ${type}; charset="UTF-8"`, 'Content-Transfer-Encoding: quoted-printable', '', quotedPrintable(body)];
  if (input.html === undefined) return [...headers, ...part('text/plain', input.text), ''].join('\r\n');
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${input.boundary}"`,
    '',
    'This is a message in MIME format.',
    '',
    `--${input.boundary}`,
    ...part('text/plain', input.text),
    `--${input.boundary}`,
    ...part('text/html', input.html),
    `--${input.boundary}--`,
    '',
  ].join('\r\n');
}

/** What goes between DATA and the final dot: a line that begins with a dot gets a second one (RFC 5321 §4.5.2). */
export const dotStuff = (data: string): string => data.replace(/\r\n\./g, '\r\n..').replace(/^\./, '..');
