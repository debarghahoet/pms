// Deterministic ids and randomness for the seed (08 §13.3: "deterministic fixtures from a fixed random seed").
// Every id is a UUID (the API's `Id` is z.uuid()) derived from a stable name, never from a running sequence, so
// adding a row to the seed never renumbers the others. That keeps the staging seed insert-if-absent across
// versions: a row already on staging keeps its id, and only new rows are added.

/** Changing it renumbers every row: only for a fresh database. */
export const SEED_NAMESPACE = 'pms-seed-v1';

/** cyrb128: four 32-bit lanes of a fast, well-mixed string hash. Not cryptographic; ids only. */
function cyrb128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

const hex8 = (n: number) => n.toString(16).padStart(8, '0');

/** A version-4-shaped UUID named by `parts`: the same parts give the same id on every run. */
export function seedId(...parts: readonly (string | number)[]): string {
  const [a, b, c, d] = cyrb128(`${SEED_NAMESPACE}|${parts.join('|')}`);
  const h = hex8(a) + hex8(b) + hex8(c) + hex8(d);
  const variant = ((Number.parseInt(h.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface Rng {
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** True with probability p. */
  chance(p: number): boolean;
}

/** sfc32, seeded from the namespace and `key`: each entity draws from its own stream. */
export function rng(key: string): Rng {
  let [a, b, c, d] = cyrb128(`${SEED_NAMESPACE}|rng|${key}`);
  const next = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
  };
}
