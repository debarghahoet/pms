// SHA-256 (FIPS 180-4) whose running state can be saved and restored. JOB-19 hashes a day's events
// 500 a tick and keeps "the running SHA-256 in job_run.cursor_json" (08 §9.6, AZ-104); WebCrypto's
// digest is one-shot and can't hand back a mid-stream state, so the day's hash is computed here.
// Tests check it against WebCrypto on arbitrary input split and restored at arbitrary points.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19] as const;
const BLOCK = 64;
const ENCODER = new TextEncoder();
const HEX = /^(?:[0-9a-f]{2})*$/;

/** A running hash as plain JSON: the eight words after the last full block, the bytes after it, and the total length. */
export interface Sha256State {
  readonly h: readonly number[];
  /** Fewer than 64 bytes, as lowercase hex. */
  readonly tail: string;
  /** Bytes hashed so far, the tail included. */
  readonly length: number;
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex: string): Uint8Array {
  if (!HEX.test(hex)) throw new RangeError('not lowercase hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function compress(h: Uint32Array, w: Uint32Array, data: Uint8Array, at: number): void {
  for (let i = 0; i < 16; i++) {
    const j = at + i * 4;
    w[i] = ((data[j] ?? 0) << 24) | ((data[j + 1] ?? 0) << 16) | ((data[j + 2] ?? 0) << 8) | (data[j + 3] ?? 0);
  }
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15] ?? 0;
    const y = w[i - 2] ?? 0;
    const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
    const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
    w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) | 0;
  }
  let a = h[0] ?? 0;
  let b = h[1] ?? 0;
  let c = h[2] ?? 0;
  let d = h[3] ?? 0;
  let e = h[4] ?? 0;
  let f = h[5] ?? 0;
  let g = h[6] ?? 0;
  let k = h[7] ?? 0;
  for (let i = 0; i < 64; i++) {
    const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + (K[i] ?? 0) + (w[i] ?? 0)) | 0;
    const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    k = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  // A Uint32Array stores each sum modulo 2^32.
  h[0] = (h[0] ?? 0) + a;
  h[1] = (h[1] ?? 0) + b;
  h[2] = (h[2] ?? 0) + c;
  h[3] = (h[3] ?? 0) + d;
  h[4] = (h[4] ?? 0) + e;
  h[5] = (h[5] ?? 0) + f;
  h[6] = (h[6] ?? 0) + g;
  h[7] = (h[7] ?? 0) + k;
}

function isWord(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
}

export class Sha256 {
  readonly #h = new Uint32Array(IV);
  readonly #w = new Uint32Array(64);
  readonly #buf = new Uint8Array(BLOCK);
  #bufLen = 0;
  #length = 0;

  /** A hash resumed from a saved state; a state that isn't one throws RangeError. */
  static restore(state: unknown): Sha256 {
    const s = (typeof state === 'object' && state !== null ? state : {}) as Partial<Record<keyof Sha256State, unknown>>;
    const { h, tail, length } = s;
    const ok =
      Array.isArray(h) &&
      h.length === 8 &&
      h.every(isWord) &&
      typeof tail === 'string' &&
      HEX.test(tail) &&
      tail.length < BLOCK * 2 &&
      typeof length === 'number' &&
      Number.isSafeInteger(length) &&
      length >= 0 &&
      length % BLOCK === tail.length / 2;
    if (!ok) throw new RangeError('not a SHA-256 state');
    const hash = new Sha256();
    hash.#h.set(h);
    const bytes = fromHex(tail);
    hash.#buf.set(bytes);
    hash.#bufLen = bytes.length;
    hash.#length = length;
    return hash;
  }

  update(input: Uint8Array | string): this {
    const data = typeof input === 'string' ? ENCODER.encode(input) : input;
    this.#length += data.length;
    let i = 0;
    if (this.#bufLen > 0) {
      i = Math.min(BLOCK - this.#bufLen, data.length);
      this.#buf.set(data.subarray(0, i), this.#bufLen);
      this.#bufLen += i;
      if (this.#bufLen < BLOCK) return this;
      compress(this.#h, this.#w, this.#buf, 0);
      this.#bufLen = 0;
    }
    for (; i + BLOCK <= data.length; i += BLOCK) compress(this.#h, this.#w, data, i);
    if (i < data.length) {
      this.#buf.set(data.subarray(i), 0);
      this.#bufLen = data.length - i;
    }
    return this;
  }

  /** The state to save; restoring it and adding more input gives the same digest as never stopping. */
  state(): Sha256State {
    return { h: Array.from(this.#h), tail: toHex(this.#buf.subarray(0, this.#bufLen)), length: this.#length };
  }

  /** The digest of everything so far. The hash itself is unchanged and can take more input. */
  digest(): Uint8Array {
    const h = this.#h.slice();
    const pad = new Uint8Array(this.#bufLen < BLOCK - 8 ? BLOCK : BLOCK * 2);
    pad.set(this.#buf.subarray(0, this.#bufLen));
    pad[this.#bufLen] = 0x80;
    const bits = this.#length * 8; // exact below 2^53
    const view = new DataView(pad.buffer);
    view.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32));
    view.setUint32(pad.length - 4, bits >>> 0);
    for (let at = 0; at < pad.length; at += BLOCK) compress(h, this.#w, pad, at);
    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) outView.setUint32(i * 4, h[i] ?? 0);
    return out;
  }

  hex(): string {
    return toHex(this.digest());
  }
}

export function sha256Hex(input: Uint8Array | string): string {
  return new Sha256().update(input).hex();
}
