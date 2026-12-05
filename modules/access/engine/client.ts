// Where a request came from, kept coarse (AZ-13): the session row and the audit event hold an address prefix and
// a user-agent hash, never the address or the user agent (06 §13.2).
import { sha256Hex } from './secrets.ts';

/**
 * Stored when the address is missing or unreadable. Cloudflare always sends CF-Connecting-IP, so this appears only
 * in local runs; 0.0.0.0/8 is never a client's address, so it can't be mistaken for one.
 */
export const UNKNOWN_IP_PREFIX = '0.0.0.0/24';

const V4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const HEXTET = /^[0-9a-f]{1,4}$/i;

function ipv4(s: string): number[] | null {
  const m = V4.exec(s);
  return m ? m.slice(1, 5).map(Number) : null;
}

/** Eight 16-bit groups, or null. Accepts `::` once, an IPv4 tail and a zone id (dropped). */
function ipv6(raw: string): number[] | null {
  const s = raw.split('%')[0] ?? '';
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const groups = (part: string): number[] | null => {
    if (part === '') return [];
    const out: number[] = [];
    const items = part.split(':');
    for (const [i, item] of items.entries()) {
      if (i === items.length - 1 && item.includes('.')) {
        const v4 = ipv4(item);
        if (!v4) return null;
        out.push(((v4[0] ?? 0) << 8) | (v4[1] ?? 0), ((v4[2] ?? 0) << 8) | (v4[3] ?? 0));
      } else {
        if (!HEXTET.test(item)) return null;
        out.push(Number.parseInt(item, 16));
      }
    }
    return out;
  };
  const head = groups(halves[0] ?? '');
  const tail = halves.length === 2 ? groups(halves[1] ?? '') : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const missing = 8 - head.length - tail.length;
  return missing >= 1 ? [...head, ...new Array<number>(missing).fill(0), ...tail] : null;
}

/** The /24 (IPv4) or /48 (IPv6) the address is in, as the audit writer checks it; IPv4-mapped IPv6 counts as IPv4. */
export function ipPrefix(ip: string | null | undefined): string {
  if (ip === null || ip === undefined) return UNKNOWN_IP_PREFIX;
  const v4 = ipv4(ip.trim());
  if (v4) return `${v4[0]}.${v4[1]}.${v4[2]}.0/24`;
  const v6 = ipv6(ip.trim());
  if (!v6) return UNKNOWN_IP_PREFIX;
  const [a = 0, b = 0, c = 0, , , f = 0, g = 0, h = 0] = v6;
  if (v6.slice(0, 5).every((x) => x === 0) && f === 0xffff) return `${g >> 8}.${g & 255}.${h >> 8}.0/24`;
  return `${a.toString(16)}:${b.toString(16)}:${c.toString(16)}::/48`;
}

/** Lower-case hex SHA-256 of the user agent (its first 512 characters), or of '' when there is none. */
export function uaHash(ua: string | null | undefined): Promise<string> {
  return sha256Hex((ua ?? '').slice(0, 512));
}
