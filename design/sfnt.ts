// A minimal reader for the font tables the fallback-metric script needs (11 §11.5).
// Reads TrueType/OpenType (.ttf, .otf) and WOFF2 files with the Node standard library only:
// WOFF2's table stream is Brotli, which node:zlib decompresses. Only untransformed tables
// are read, plus hmtx's advance widths, which WOFF2 keeps first even when it transforms hmtx.
import { brotliDecompressSync } from 'node:zlib';

export type FontTables = {
  unitsPerEm: number;
  ascender: number; // hhea
  descender: number; // hhea (negative)
  lineGap: number; // hhea
  /** In font units; undefined if there is no glyph. `tabular` applies the font's 'tnum' substitutions. */
  advance: (codePoint: number, tabular?: boolean) => number | undefined;
  hasCodePoint: (codePoint: number) => boolean;
  codePoints: number[]; // every mapped code point, ascending
  features: Set<string>; // GSUB and GPOS feature tags, for example 'tnum'
  axes: string[]; // variation axis tags from fvar, for example ['wght']; [] for a static font
};

// WOFF2 known table tags (WOFF2 spec, table 1), index 0 to 62; 63 means an explicit tag follows.
const KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ',
  'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS',
  'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc',
  'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop',
  'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

type RawTable = { data: Buffer; transformed: boolean };

function readSfntTables(buf: Buffer): Map<string, RawTable> {
  const tables = new Map<string, RawTable>();
  const numTables = buf.readUInt16BE(4);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = buf.toString('latin1', rec, rec + 4);
    const offset = buf.readUInt32BE(rec + 8);
    const length = buf.readUInt32BE(rec + 12);
    tables.set(tag, { data: buf.subarray(offset, offset + length), transformed: false });
  }
  return tables;
}

function readWoff2Tables(buf: Buffer): Map<string, RawTable> {
  const numTables = buf.readUInt16BE(12);
  const compressedSize = buf.readUInt32BE(20);
  let p = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = buf.readUInt8(p++);
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('WOFF2: UIntBase128 longer than 5 bytes');
  };
  const entries: { tag: string; length: number; transformed: boolean }[] = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf.readUInt8(p++);
    const index = flags & 0x3f;
    const version = flags >> 6;
    let tag: string;
    if (index === 63) {
      tag = buf.toString('latin1', p, p + 4);
      p += 4;
    } else {
      const known = KNOWN_TAGS[index];
      if (known === undefined) throw new Error(`WOFF2: unknown tag index ${index}`);
      tag = known;
    }
    const origLength = base128();
    const isGlyfOrLoca = tag === 'glyf' || tag === 'loca';
    const transformed = isGlyfOrLoca ? version !== 3 : version !== 0;
    const length = transformed ? base128() : origLength;
    entries.push({ tag, length, transformed });
  }
  if (buf.readUInt32BE(4) === 0x74746366) throw new Error('WOFF2: font collections are not supported');
  const stream = brotliDecompressSync(buf.subarray(p, p + compressedSize));
  const total = entries.reduce((sum, e) => sum + e.length, 0);
  if (total !== stream.length) throw new Error(`WOFF2: table lengths ${total} do not match the stream ${stream.length}`);
  const tables = new Map<string, RawTable>();
  let offset = 0;
  for (const e of entries) {
    tables.set(e.tag, { data: stream.subarray(offset, offset + e.length), transformed: e.transformed });
    offset += e.length;
  }
  return tables;
}

function need(tables: Map<string, RawTable>, tag: string): RawTable {
  const t = tables.get(tag);
  if (!t) throw new Error(`font has no '${tag}' table`);
  if (t.transformed && tag !== 'hmtx') throw new Error(`'${tag}' is transformed; this reader does not undo transforms`);
  return t;
}

/** cmap: code point → glyph id, from a format 4 or format 12 Unicode subtable. */
function readCmap(cmap: Buffer): Map<number, number> {
  const numTables = cmap.readUInt16BE(2);
  const candidates: { score: number; offset: number }[] = [];
  for (let i = 0; i < numTables; i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const offset = cmap.readUInt32BE(8 + i * 8);
    const format = cmap.readUInt16BE(offset);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (unicode && (format === 4 || format === 12)) candidates.push({ score: format === 12 ? 2 : 1, offset });
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) throw new Error('cmap has no Unicode format 4 or 12 subtable');
  const map = new Map<number, number>();
  const o = best.offset;
  if (cmap.readUInt16BE(o) === 12) {
    const groups = cmap.readUInt32BE(o + 12);
    for (let g = 0; g < groups; g++) {
      const at = o + 16 + g * 12;
      const start = cmap.readUInt32BE(at);
      const end = cmap.readUInt32BE(at + 4);
      const glyph = cmap.readUInt32BE(at + 8);
      for (let c = start; c <= end; c++) map.set(c, glyph + (c - start));
    }
    return map;
  }
  const segX2 = cmap.readUInt16BE(o + 6);
  const ends = o + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const rangeOffsets = deltas + segX2;
  for (let s = 0; s < segX2 / 2; s++) {
    const end = cmap.readUInt16BE(ends + s * 2);
    const start = cmap.readUInt16BE(starts + s * 2);
    const delta = cmap.readInt16BE(deltas + s * 2);
    const rangeOffset = cmap.readUInt16BE(rangeOffsets + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let glyph: number;
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
      else {
        const at = rangeOffsets + s * 2 + rangeOffset + (c - start) * 2;
        const raw = cmap.readUInt16BE(at);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      if (glyph !== 0) map.set(c, glyph);
    }
  }
  return map;
}

/** fvar: the variation axes' tags, in the font's order. */
function axisTags(table: RawTable | undefined): string[] {
  if (!table) return [];
  const d = table.data;
  const [offset, count, size] = [d.readUInt16BE(4), d.readUInt16BE(8), d.readUInt16BE(10)];
  return Array.from({ length: count }, (_, i) => d.toString('latin1', offset + i * size, offset + i * size + 4));
}

function featureTags(table: RawTable | undefined): string[] {
  if (!table) return [];
  const d = table.data;
  const list = d.readUInt16BE(6);
  const count = d.readUInt16BE(list);
  const tags: string[] = [];
  for (let i = 0; i < count; i++) tags.push(d.toString('latin1', list + 2 + i * 6, list + 6 + i * 6));
  return tags;
}

/** Glyphs covered by an OpenType Coverage table, in coverage-index order. */
function coverage(d: Buffer, at: number): number[] {
  const glyphs: number[] = [];
  const format = d.readUInt16BE(at);
  const count = d.readUInt16BE(at + 2);
  for (let i = 0; i < count; i++) {
    if (format === 1) glyphs.push(d.readUInt16BE(at + 4 + i * 2));
    else {
      const start = d.readUInt16BE(at + 4 + i * 6);
      const end = d.readUInt16BE(at + 6 + i * 6);
      for (let g = start; g <= end; g++) glyphs.push(g);
    }
  }
  return glyphs;
}

/** A GSUB feature's single substitutions (lookup type 1) as glyph → glyph, e.g. 'tnum' digits. */
function singleSubstitutions(table: RawTable | undefined, feature: string): Map<number, number> {
  const subs = new Map<number, number>();
  if (!table) return subs;
  const d = table.data;
  const featureList = d.readUInt16BE(6);
  const lookupList = d.readUInt16BE(8);
  const lookups = new Set<number>();
  for (let i = 0; i < d.readUInt16BE(featureList); i++) {
    const rec = featureList + 2 + i * 6;
    if (d.toString('latin1', rec, rec + 4) !== feature) continue;
    const f = featureList + d.readUInt16BE(rec + 4);
    for (let j = 0; j < d.readUInt16BE(f + 2); j++) lookups.add(d.readUInt16BE(f + 4 + j * 2));
  }
  for (const index of lookups) {
    const lookup = lookupList + d.readUInt16BE(lookupList + 2 + index * 2);
    if (d.readUInt16BE(lookup) !== 1) continue; // only single substitution
    for (let s = 0; s < d.readUInt16BE(lookup + 4); s++) {
      const sub = lookup + d.readUInt16BE(lookup + 6 + s * 2);
      const glyphs = coverage(d, sub + d.readUInt16BE(sub + 2));
      const format = d.readUInt16BE(sub);
      glyphs.forEach((g, k) => {
        subs.set(g, format === 1 ? (g + d.readInt16BE(sub + 4)) & 0xffff : d.readUInt16BE(sub + 6 + k * 2));
      });
    }
  }
  return subs;
}

/** Reads the metric tables of a .ttf, .otf or .woff2 file. */
export function readFontTables(buf: Buffer): FontTables {
  const signature = buf.toString('latin1', 0, 4);
  const tables = signature === 'wOF2' ? readWoff2Tables(buf) : readSfntTables(buf);
  const head = need(tables, 'head').data;
  if (head.readUInt32BE(12) !== 0x5f0f3cf5) throw new Error("'head' magic number is wrong");
  const hhea = need(tables, 'hhea').data;
  const numberOfHMetrics = hhea.readUInt16BE(34);
  const hmtx = need(tables, 'hmtx');
  // Untransformed hmtx is {advanceWidth, lsb} pairs; WOFF2's transformed hmtx is a flags byte, then the advances.
  const advanceAt = (glyph: number): number => {
    const i = Math.min(glyph, numberOfHMetrics - 1);
    return hmtx.transformed ? hmtx.data.readUInt16BE(1 + i * 2) : hmtx.data.readUInt16BE(i * 4);
  };
  const cmap = readCmap(need(tables, 'cmap').data);
  const tnum = singleSubstitutions(tables.get('GSUB'), 'tnum');
  return {
    unitsPerEm: head.readUInt16BE(18),
    ascender: hhea.readInt16BE(4),
    descender: hhea.readInt16BE(6),
    lineGap: hhea.readInt16BE(8),
    advance: (codePoint, tabular = false) => {
      const glyph = cmap.get(codePoint);
      if (glyph === undefined) return undefined;
      return advanceAt(tabular ? (tnum.get(glyph) ?? glyph) : glyph);
    },
    hasCodePoint: (codePoint) => cmap.has(codePoint),
    codePoints: [...cmap.keys()].sort((a, b) => a - b),
    features: new Set([...featureTags(tables.get('GSUB')), ...featureTags(tables.get('GPOS'))]),
    axes: axisTags(tables.get('fvar')),
  };
}

/**
 * Width of a string in em, from advance widths alone (no kerning or other shaping).
 * `tabular` measures it as `font-variant-numeric: tabular-nums` draws it.
 */
export function widthInEm(font: FontTables, text: string, tabular = false): number {
  let units = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const adv = font.advance(cp, tabular);
    if (adv === undefined) throw new Error(`no glyph for U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    units += adv;
  }
  return units / font.unitsPerEm;
}
