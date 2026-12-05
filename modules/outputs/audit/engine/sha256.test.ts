// The resumable SHA-256 behind JOB-19's running hash (08 §9.6, AZ-104).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromHex, Sha256, sha256Hex, type Sha256State, toHex } from './sha256.ts';

async function webCrypto(bytes: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

describe('sha256Hex matches FIPS 180-4 test vectors', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
    [
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
      'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
    ],
  ])('%j', (input, expected) => {
    expect(sha256Hex(input)).toBe(expected);
  });

  it('one million a', () => {
    expect(sha256Hex('a'.repeat(1_000_000))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });

  it('hashes strings as UTF-8', async () => {
    const text = 'Ünïcødé ✓ 𝄞';
    expect(sha256Hex(text)).toBe(await webCrypto(new TextEncoder().encode(text)));
  });
});

describe('Sha256 resumes from a saved state', () => {
  it('equals WebCrypto for any input, split anywhere, saved as JSON and restored at every split', async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 400 }), fc.array(fc.nat({ max: 400 }), { maxLength: 6 }), async (bytes, cuts) => {
        const points = [...new Set(cuts.map((c) => c % (bytes.length + 1)))].sort((a, b) => a - b);
        let hash = new Sha256();
        let from = 0;
        for (const at of [...points, bytes.length]) {
          hash.update(bytes.subarray(from, at));
          from = at;
          hash = Sha256.restore(JSON.parse(JSON.stringify(hash.state())));
        }
        expect(hash.hex()).toBe(await webCrypto(bytes));
      }),
      { numRuns: 300 },
    );
  });

  it('can digest, then take more input, as if it had never stopped', () => {
    const hash = new Sha256().update('ab');
    expect(hash.hex()).toBe(sha256Hex('ab'));
    expect(hash.update('c').hex()).toBe(sha256Hex('abc'));
  });

  it('counts lengths past one block and across the 56-byte padding edge', () => {
    for (const n of [55, 56, 57, 63, 64, 65, 119, 120, 128]) {
      const bytes = new Uint8Array(n).fill(0x61);
      expect(new Sha256().update(bytes).hex()).toBe(sha256Hex('a'.repeat(n)));
    }
  });

  it('refuses anything that is not a saved state', () => {
    const good = new Sha256().update('abc').state();
    const bad: unknown[] = [
      null,
      'state',
      { ...good, h: good.h.slice(1) },
      { ...good, h: [...good.h.slice(1), -1] },
      { ...good, h: [...good.h.slice(1), 2 ** 32] },
      { ...good, tail: 'abc' },
      { ...good, tail: 'ABCDEF' },
      { ...good, tail: '00'.repeat(64), length: 64 },
      { ...good, length: 4 },
      { ...good, length: -61 },
      { ...good, length: 3.5 },
    ];
    for (const state of bad) expect(() => Sha256.restore(state as Sha256State)).toThrow(RangeError);
    expect(Sha256.restore(good).hex()).toBe(sha256Hex('abc'));
  });
});

describe('hex', () => {
  it('round-trips bytes and refuses what is not lower-case hex', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        expect(fromHex(toHex(bytes))).toEqual(bytes);
      }),
    );
    for (const s of ['0', 'zz', 'AB']) expect(() => fromHex(s)).toThrow(RangeError);
  });
});
