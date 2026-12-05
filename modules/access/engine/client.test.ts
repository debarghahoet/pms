// The coarse request origin (AZ-13) and the values compared at sign-in (08 §8.1, §A4.1a). Addresses are from the
// documentation ranges (RFC 5737, RFC 3849).
import { describe, expect, it } from 'vitest';
import { ipPrefix, UNKNOWN_IP_PREFIX, uaHash } from './client.ts';
import { codeMatches, isSessionId, newSessionId, sessionIdHash, sha256Hex } from './secrets.ts';

describe('ipPrefix', () => {
  it.each([
    ['192.0.2.10', '192.0.2.0/24'],
    [' 198.51.100.255 ', '198.51.100.0/24'],
    ['2001:db8:12:3456::1', '2001:db8:12::/48'],
    ['2001:DB8:0012:3456:0:0:0:1', '2001:db8:12::/48'],
    ['2001:db8::', '2001:db8:0::/48'],
    ['::1', '0:0:0::/48'],
    ['fe80::1%eth0', 'fe80:0:0::/48'],
    ['::ffff:192.0.2.10', '192.0.2.0/24'],
    ['2001:db8:1:2:3:4:192.0.2.1', '2001:db8:1::/48'],
  ])('%s is in %s', (ip, prefix) => {
    expect(ipPrefix(ip)).toBe(prefix);
  });

  it.each([null, undefined, '', 'unknown', '192.0.2', '256.0.2.1', '192.0.2.01x', '1:2:3:4:5:6:7:8:9', '1::2::3', '12345::1', ':::'])(
    'stores %j as the unknown prefix',
    (ip) => {
      expect(ipPrefix(ip)).toBe(UNKNOWN_IP_PREFIX);
    },
  );

  it('hashes the first 512 characters of the user agent, and an absent one as empty', async () => {
    expect(await uaHash(undefined)).toBe(await sha256Hex(''));
    expect(await uaHash(`${'a'.repeat(512)}tail`)).toBe(await sha256Hex('a'.repeat(512)));
  });
});

describe('session ids and codes', () => {
  const pepper = 'p'.repeat(32);

  it('makes 43-character base64url ids, never the same twice', () => {
    const [a, b] = [newSessionId(), newSessionId()];
    expect(isSessionId(a) && isSessionId(b)).toBe(true);
    expect(a).not.toBe(b);
    for (const bad of ['', 'x'.repeat(42), 'x'.repeat(44), `${'x'.repeat(42)}=`, 42]) expect(isSessionId(bad)).toBe(false);
  });

  it('hashes sid ‖ pepper, and refuses a malformed id or a short pepper', async () => {
    const sid = newSessionId();
    expect(await sessionIdHash(sid, pepper)).toBe(await sha256Hex(sid + pepper));
    await expect(sessionIdHash('short', pepper)).rejects.toThrow();
    await expect(sessionIdHash(sid, ' '.repeat(40))).rejects.toThrow();
    await expect(sessionIdHash(sid, 'p'.repeat(31))).rejects.toThrow();
  });

  it('compares codes whole, whatever their lengths', async () => {
    expect(await codeMatches('same-code', 'same-code')).toBe(true);
    for (const other of ['same-cod', 'same-code ', 'SAME-CODE', '']) expect(await codeMatches(other, 'same-code')).toBe(false);
  });
});
