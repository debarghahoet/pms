// The pieces of a message that are easy to get wrong: addresses, encoded header text, the date, quoted-printable lines.
import { describe, expect, it } from 'vitest';
import { buildMessage, dotStuff, encodeHeaderText, formatMailbox, parseMailbox, quotedPrintable, rfc5322Date } from './mime.ts';

const decodeWords = (header: string): string =>
  header
    .split('\r\n ')
    .map((word) => /^=\?UTF-8\?B\?(.*)\?=$/.exec(word)?.[1] ?? word)
    .map((b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))))
    .join('');

describe('addresses', () => {
  it('reads a name and an address, or a bare address, and refuses anything that could add a header', () => {
    expect(parseMailbox('Performance <noreply@synthetic.example>')).toEqual({ name: 'Performance', address: 'noreply@synthetic.example' });
    expect(parseMailbox('"Team, Performance" <noreply@synthetic.example>')).toEqual({ name: 'Team, Performance', address: 'noreply@synthetic.example' });
    expect(parseMailbox(' noreply@synthetic.example ')).toEqual({ name: null, address: 'noreply@synthetic.example' });
    expect(parseMailbox('<noreply@synthetic.example>')).toEqual({ name: null, address: 'noreply@synthetic.example' });
    for (const bad of ['', 'Performance', 'a@b', 'a b@synthetic.example', 'A <a@synthetic.example>\r\nBcc: b@synthetic.example', 'A <a@synthetic.example\n>']) expect(parseMailbox(bad), bad).toBeNull();
  });

  it('writes a name quoted or encoded as its characters need', () => {
    expect(formatMailbox({ name: 'Performance', address: 'a@synthetic.example' })).toBe('Performance <a@synthetic.example>');
    expect(formatMailbox({ name: 'Team, Performance', address: 'a@synthetic.example' })).toBe('"Team, Performance" <a@synthetic.example>');
    expect(formatMailbox({ name: 'Say "hi"', address: 'a@synthetic.example' })).toBe('"Say \\"hi\\"" <a@synthetic.example>');
    expect(formatMailbox({ name: 'Zoë', address: 'a@synthetic.example' })).toMatch(/^=\?UTF-8\?B\?.+\?= <a@synthetic\.example>$/);
    expect(formatMailbox({ name: null, address: 'a@synthetic.example' })).toBe('a@synthetic.example');
  });
});

describe('header text', () => {
  it('leaves ASCII alone and encodes the rest in words that end on a character, each short enough', () => {
    expect(encodeHeaderText("You're invited")).toBe("You're invited");
    const text = 'Ihre Einladung für das Leistungs-Portal: 你好，欢迎来到绩效工作区 🎯';
    const encoded = encodeHeaderText(text);
    expect(encoded).toMatch(/^=\?UTF-8\?B\?/);
    for (const word of encoded.split('\r\n ')) expect(word.length).toBeLessThanOrEqual(60);
    expect(decodeWords(encoded)).toBe(text);
  });

  it('puts a line break in a value on one line', () => {
    expect(encodeHeaderText('Hello\r\nBcc: x@synthetic.example')).toBe('Hello Bcc: x@synthetic.example');
  });
});

describe('the date', () => {
  it('writes an instant as an RFC 5322 date, with the right day of the week', () => {
    expect(rfc5322Date('2026-12-10T09:30:00.000Z')).toBe('Thu, 10 Dec 2026 09:30:00 +0000');
    expect(rfc5322Date('2024-02-29T23:59:59Z')).toBe('Thu, 29 Feb 2024 23:59:59 +0000');
    expect(rfc5322Date('1970-01-01T00:00:00.000Z')).toBe('Thu, 1 Jan 1970 00:00:00 +0000');
    expect(rfc5322Date('2000-01-01T00:00:00.000Z')).toBe('Sat, 1 Jan 2000 00:00:00 +0000');
    expect(rfc5322Date('yesterday')).toBeNull();
  });
});

describe('quoted-printable', () => {
  const decode = (text: string): string =>
    new TextDecoder().decode(Uint8Array.from(text.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), (c) => c.charCodeAt(0)));

  it('round-trips text, and keeps every line to 76 characters', () => {
    const long = `${'word '.repeat(60)}end`;
    const text = `Plain line\n${long}\nEquals = sign, tab\there, trailing space \nÜber 你好 🎯 and a very long ${'é'.repeat(80)}\n\n.leading dot\nlast`;
    const encoded = quotedPrintable(text);
    for (const line of encoded.split('\r\n')) expect(line.length, line).toBeLessThanOrEqual(76);
    expect(decode(encoded)).toBe(text.replace(/\n/g, '\r\n'));
    expect(encoded).toContain('=3D'); // the equals sign
    expect(encoded).toContain('space=20\r\n'); // a space at the end of a line
    expect(encoded).not.toMatch(/[^\x20-\x7E\r\n\t]/); // 7-bit
  });

  it('never splits an encoded byte across lines', () => {
    for (const line of quotedPrintable('é'.repeat(200)).split('\r\n')) expect(line.replace(/=$/, '')).toMatch(/^(=[0-9A-F]{2})+$/);
  });
});

describe('the message', () => {
  const base = { from: { name: 'Performance', address: 'a@synthetic.example' }, to: 'b@synthetic.example', subject: 'Hello', text: 'Plain', date: '2026-12-10T09:30:00.000Z', messageId: 'id@synthetic.example', boundary: '=_pms_abc' };

  it('is a single text part without HTML, and multipart/alternative with it, text first', () => {
    const plain = buildMessage(base);
    expect(plain).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(plain).not.toContain('multipart');
    expect(plain.endsWith('\r\n')).toBe(true);

    const both = buildMessage({ ...base, html: '<p>Hi</p>' });
    expect(both.indexOf('text/plain')).toBeLessThan(both.indexOf('text/html'));
    expect(both).toContain('boundary="=_pms_abc"');
    expect(both).toContain('\r\n--=_pms_abc--\r\n');
    expect(both).toContain('Content-Transfer-Encoding: quoted-printable');
  });

  it('doubles a dot at the start of a line for DATA', () => {
    expect(dotStuff('.a\r\nb\r\n.\r\n..c\r\n')).toBe('..a\r\nb\r\n..\r\n...c\r\n');
  });
});
