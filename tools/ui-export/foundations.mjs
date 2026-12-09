// Foundation sheets for Figma, drawn from the kit's tokens (packages/ui/src/tokens.css): colours, type scale, spacing, radii and shadows.
// Every label is a <text> with <tspan>s in Manrope, so a designer can edit or restyle it. Nothing here names a value: it all comes from the file.
import { readFileSync } from 'node:fs';

const FONT = 'Manrope';
// Sheet colours come from the tokens (set in buildFoundations); these are only the fallback if a token is missing.
let INK = '#000000';
let MUTED = '#666666';
let LINE = '#dddddd';
let ACCENT = '#0b5bd6';
let ACCENT_SUBTLE = '#eeeeee';
let CANVAS = '#ffffff';

/** The first :root block's custom properties, in file order. */
export function readTokens(path) {
  const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const start = css.indexOf(':root');
  const open = css.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  const tokens = new Map();
  for (const m of css.slice(open + 1, end).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(m[1], m[2].trim());
  return tokens;
}

/** A token's value with var() chains followed, and the first reference on the way (what the token points at). */
function resolver(tokens) {
  const resolve = (name, seen = new Set()) => {
    let v = tokens.get(name);
    if (v === undefined || seen.has(name)) return v ?? '';
    seen.add(name);
    const m = /^var\((--[\w-]+)\)$/.exec(v);
    if (m) return resolve(m[1], seen);
    return v.replace(/var\((--[\w-]+)\)/g, (_a, n) => resolve(n, seen));
  };
  const via = (name) => {
    const m = /^var\((--[\w-]+)\)$/.exec(tokens.get(name) ?? '');
    return m ? m[1] : '';
  };
  return { resolve, via };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v) => String(Math.round(v * 100) / 100);

function rgba(value) {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(value);
  return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
}
const hex = (c) => `#${[c.r, c.g, c.b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
const px = (v) => {
  const f = parseFloat(v);
  return Number.isFinite(f) ? f : 0;
};

class Sheet {
  constructor(name, width) {
    this.name = name;
    this.width = width;
    this.parts = [];
    this.defs = [];
    this.height = 0;
  }
  text(x, y, str, { size = 13, weight = 400, fill = INK, opacity = 1, spacing = 0 } = {}) {
    this.parts.push(
      `<text font-family="${FONT}" font-size="${size}" font-weight="${weight}"${spacing ? ` letter-spacing="${n2(spacing)}"` : ''} fill="${fill}"${opacity < 1 ? ` fill-opacity="${n2(opacity)}"` : ''}><tspan x="${n2(x)}" y="${n2(y)}">${esc(str)}</tspan></text>`,
    );
  }
  rect(x, y, w, h, { fill = 'none', stroke, strokeWidth = 1, rx = 0, opacity = 1, id, filter } = {}) {
    const hs = stroke ? strokeWidth / 2 : 0;
    this.parts.push(
      `<rect${id ? ` id="${esc(id)}"` : ''} x="${n2(x + hs)}" y="${n2(y + hs)}" width="${n2(w - hs * 2)}" height="${n2(h - hs * 2)}"${rx ? ` rx="${n2(Math.max(0, rx - hs))}"` : ''} fill="${fill}"${opacity < 1 ? ` fill-opacity="${n2(opacity)}"` : ''}${stroke ? ` stroke="${stroke}" stroke-width="${strokeWidth}"` : ''}${filter ? ` filter="url(#${filter})"` : ''}/>`,
    );
  }
  group(id, fn) {
    const before = this.parts.length;
    fn();
    const inner = this.parts.splice(before).join('');
    this.parts.push(`<g id="${esc(id)}">${inner}</g>`);
  }
  end(y) {
    this.height = Math.ceil(y);
  }
  toString() {
    const defs = this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '';
    return (
      `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}" height="${this.height}" viewBox="0 0 ${this.width} ${this.height}">` +
      `<title>${esc(this.name)}</title>${defs}<rect id="Background" width="${this.width}" height="${this.height}" fill="${CANVAS}"/><g id="${esc(this.name)}">${this.parts.join('')}</g></svg>\n`
    );
  }
}

const MARGIN = 48;

function colourSheet(title, subtitle, groups, cols) {
  const cell = 240;
  const sw = 72;
  const width = MARGIN * 2 + cols * cell;
  const s = new Sheet(title, width);
  s.text(MARGIN, MARGIN + 20, title, { size: 28, weight: 700 });
  s.text(MARGIN, MARGIN + 46, subtitle, { size: 14, fill: MUTED });
  let y = MARGIN + 96;
  for (const [group, items] of groups) {
    if (!items.length) continue;
    s.text(MARGIN, y, group, { size: 16, weight: 600 });
    y += 20;
    items.forEach((it, i) => {
      const x = MARGIN + (i % cols) * cell;
      const yy = y + Math.floor(i / cols) * (sw + 24);
      s.group(`Swatch / ${it.name}`, () => {
        s.rect(x, yy, sw, sw, { fill: hex(it.colour), opacity: it.colour.a, stroke: LINE, rx: 8, id: it.name });
        s.text(x + sw + 12, yy + 22, it.name, { size: 13, weight: 600 });
        s.text(x + sw + 12, yy + 40, it.value, { size: 12, fill: MUTED });
        if (it.via) s.text(x + sw + 12, yy + 56, `→ ${it.via}`, { size: 12, fill: MUTED });
      });
    });
    y += Math.ceil(items.length / cols) * (sw + 24) + 28;
  }
  s.end(y);
  return s;
}

export function buildFoundations(tokensPath) {
  const tokens = readTokens(tokensPath);
  const { resolve, via } = resolver(tokens);
  const names = [...tokens.keys()];
  const sheets = [];
  const pick = (name, fallback) => {
    const c = rgba(resolve(name));
    return c ? hex(c) : fallback;
  };
  INK = pick('--color-text', INK);
  MUTED = pick('--color-text-muted', MUTED);
  LINE = pick('--color-border', LINE);
  ACCENT = pick('--color-accent', ACCENT);
  ACCENT_SUBTLE = pick('--color-accent-subtle-bg', ACCENT_SUBTLE);
  CANVAS = pick('--color-bg-canvas', CANVAS);

  // colours: primitives by family, then the semantic names by role
  const colourOf = (name) => rgba(resolve(name));
  const swatch = (name) => {
    const colour = colourOf(name);
    if (!colour) return null;
    const value = colour.a < 1 ? `${hex(colour)} at ${Math.round(colour.a * 100)}%` : hex(colour).toUpperCase();
    return { name: name.slice(2), colour, value, via: via(name).slice(2) };
  };
  const primitives = new Map();
  for (const name of names) {
    const m = /^--([a-z]+)-(\d+)$/.exec(name);
    if (!m || !colourOf(name)) continue;
    primitives.set(m[1], [...(primitives.get(m[1]) ?? []), swatch(name)]);
  }
  sheets.push(['colours-primitives', colourSheet('Colours: primitives', 'The palette. Components use the semantic names on the next sheet.', [...primitives].map(([g, i]) => [titleOf(g), i]), 4)]);

  const semantic = new Map();
  for (const name of names) {
    const m = /^--color-([a-z]+)(?:-|$)/.exec(name);
    if (!m) continue;
    const sw = swatch(name);
    if (!sw) continue;
    semantic.set(m[1], [...(semantic.get(m[1]) ?? []), sw]);
  }
  sheets.push(['colours-semantic', colourSheet('Colours: semantic', 'Each name, its value, and the primitive it points at.', [...semantic].map(([g, i]) => [titleOf(g), i]), 4)]);

  // type scale: each --text-<step> that has a line height, then the roles built on them
  const isStep = (n) => /^--text-[a-z0-9]+$/.test(n) && tokens.has(`${n}-lh`) && /^[\d.]+px$/.test(tokens.get(n) ?? '');
  const steps = names.filter(isStep);
  const roles = names.filter((n) => /^--text-[a-z-]+$/.test(n) && tokens.has(`${n}-lh`) && tokens.has(`${n}-weight`) && !isStep(n));
  const type = new Sheet('Type scale', 1200);
  type.text(MARGIN, MARGIN + 20, 'Type scale', { size: 28, weight: 700 });
  type.text(MARGIN, MARGIN + 46, `Set in ${FONT}. Size, line height, weight and tracking come from the tokens.`, { size: 14, fill: MUTED });
  let ty = MARGIN + 96;
  const row = (name, label) => {
    const size = px(resolve(name));
    const lh = px(resolve(`${name}-lh`));
    const weight = parseInt(resolve(`${name}-weight`), 10) || 400;
    const track = px(resolve(`${name}-tracking`));
    const h = Math.max(lh, size * 1.25) + 16;
    type.group(`Type / ${label}`, () => {
      type.text(MARGIN, ty + h / 2 + 4, label, { size: 13, weight: 600 });
      type.text(MARGIN, ty + h / 2 + 22, `${n2(size)} / ${n2(lh)}  ·  ${weight}  ·  tracking ${n2(track)}  ·  opacity 100%`, { size: 12, fill: MUTED });
      type.text(MARGIN + 300, ty + (h + size * 0.72) / 2, 'The quick brown fox jumps over 0123456789', { size, weight, spacing: track });
    });
    ty += h + 10;
  };
  type.text(MARGIN, ty, 'Scale', { size: 16, weight: 600 });
  ty += 24;
  for (const n of steps) row(n, n.slice(2));
  ty += 18;
  type.text(MARGIN, ty, 'Roles', { size: 16, weight: 600 });
  ty += 24;
  for (const n of roles) row(n, n.slice(2));
  ty += 18;
  type.text(MARGIN, ty, 'Text colours', { size: 16, weight: 600 });
  ty += 28;
  for (const n of names.filter((k) => /^--color-(text|print-text)/.test(k))) {
    const c = colourOf(n);
    if (!c) continue;
    type.group(`Text colour / ${n.slice(8)}`, () => {
      type.text(MARGIN, ty, n.slice(2), { size: 13, weight: 600 });
      type.text(MARGIN, ty + 18, `${hex(c).toUpperCase()}  ·  opacity ${Math.round(c.a * 100)}%`, { size: 12, fill: MUTED });
      type.text(MARGIN + 300, ty + 10, 'The quick brown fox jumps over 0123456789', { size: 16, fill: hex(c), opacity: c.a });
    });
    ty += 44;
  }
  type.end(ty + 24);
  sheets.push(['type-scale', type]);

  // spacing ladder
  const space = names.filter((n) => /^--space-/.test(n));
  const sp = new Sheet('Spacing', 1200);
  sp.text(MARGIN, MARGIN + 20, 'Spacing ladder', { size: 28, weight: 700 });
  sp.text(MARGIN, MARGIN + 46, 'Every gap and padding is one of these steps.', { size: 14, fill: MUTED });
  let sy = MARGIN + 96;
  for (const n of space) {
    const v = px(resolve(n));
    sp.group(`Space / ${n.slice(8)}`, () => {
      sp.text(MARGIN, sy + 15, n.slice(2), { size: 13, weight: 600 });
      sp.text(MARGIN + 150, sy + 15, `${n2(v)} px`, { size: 12, fill: MUTED });
      if (v > 0) sp.rect(MARGIN + 260, sy, v, 24, { fill: ACCENT, id: `Bar ${n.slice(2)}` });
    });
    sy += 40;
  }
  sp.end(sy + 24);
  sheets.push(['spacing', sp]);

  // radii
  const radii = names.filter((n) => /^--radius-/.test(n));
  const cell = 160;
  const rd = new Sheet('Radii', MARGIN * 2 + cell * 5);
  rd.text(MARGIN, MARGIN + 20, 'Corner radii', { size: 28, weight: 700 });
  rd.text(MARGIN, MARGIN + 46, 'Primitives first, then the roles that use them.', { size: 14, fill: MUTED });
  let ry = MARGIN + 96;
  radii.forEach((n, i) => {
    const x = MARGIN + (i % 5) * cell;
    const y = ry + Math.floor(i / 5) * 170;
    const v = Math.min(px(resolve(n)), 48);
    rd.group(`Radius / ${n.slice(9)}`, () => {
      rd.rect(x, y, 96, 96, { fill: ACCENT_SUBTLE, stroke: ACCENT, rx: v, id: n.slice(2) });
      rd.text(x, y + 118, n.slice(2), { size: 13, weight: 600 });
      rd.text(x, y + 136, resolve(n) === '9999px' ? 'full' : resolve(n), { size: 12, fill: MUTED });
      if (via(n)) rd.text(x, y + 152, `→ ${via(n).slice(2)}`, { size: 12, fill: MUTED });
    });
  });
  rd.end(ry + Math.ceil(radii.length / 5) * 170 + 24);
  sheets.push(['radii', rd]);

  // shadows
  const shadowNames = names.filter((n) => /^--shadow-/.test(n));
  const sh = new Sheet('Shadows', MARGIN * 2 + 260 * Math.max(1, shadowNames.length));
  sh.text(MARGIN, MARGIN + 20, 'Shadows', { size: 28, weight: 700 });
  sh.text(MARGIN, MARGIN + 46, 'Elevation steps. Each card shows its shadow.', { size: 14, fill: MUTED });
  shadowNames.forEach((n, i) => {
    const x = MARGIN + i * 260;
    const y = MARGIN + 110;
    const layers = parseShadows(resolve(n));
    let filter;
    if (layers.length) {
      filter = `shadow-${i + 1}`;
      sh.defs.push(shadowFilter(filter, layers, x, y, 200, 120));
    }
    sh.group(`Shadow / ${n.slice(9)}`, () => {
      sh.rect(x, y, 200, 120, { fill: CANVAS, stroke: layers.length ? undefined : LINE, rx: 12, filter, id: n.slice(2) });
      sh.text(x, y + 160, n.slice(2), { size: 13, weight: 600 });
      sh.text(x, y + 178, resolve(n), { size: 12, fill: MUTED });
    });
  });
  sh.end(MARGIN + 110 + 120 + 80);
  sheets.push(['shadows', sh]);

  return sheets.map(([file, sheet]) => ({ file, svg: sheet.toString() }));
}

const titleOf = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function parseShadows(value) {
  if (!value || value === 'none') return [];
  const out = [];
  let depth = 0;
  let cur = '';
  const parts = [];
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const cm = /rgba?\([^)]*\)/.exec(p);
    if (!cm) continue;
    const c = rgba(cm[0]);
    const nums = p.replace(cm[0], '').trim().split(/\s+/).map(px);
    if (c) out.push({ c, x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0 });
  }
  return out;
}

function shadowFilter(id, layers, x, y, w, h) {
  let pad = 0;
  for (const s of layers) pad = Math.max(pad, Math.abs(s.x) + Math.abs(s.y) + s.blur * 2);
  pad = Math.ceil(pad) + 2;
  let f = `<filter id="${id}" x="${n2(x - pad)}" y="${n2(y - pad)}" width="${n2(w + pad * 2)}" height="${n2(h + pad * 2)}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="BackgroundImageFix"/>`;
  let prev = 'BackgroundImageFix';
  layers.forEach((s, i) => {
    f +=
      '<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>' +
      `<feOffset dx="${n2(s.x)}" dy="${n2(s.y)}"/><feGaussianBlur stdDeviation="${n2(s.blur / 2)}"/><feComposite in2="hardAlpha" operator="out"/>` +
      `<feColorMatrix type="matrix" values="0 0 0 0 ${n2(s.c.r / 255)} 0 0 0 0 ${n2(s.c.g / 255)} 0 0 0 0 ${n2(s.c.b / 255)} 0 0 0 ${n2(s.c.a)} 0"/>` +
      `<feBlend mode="normal" in2="${prev}" result="effect${i + 1}"/>`;
    prev = `effect${i + 1}`;
  });
  return `${f}<feBlend mode="normal" in="SourceGraphic" in2="${prev}" result="shape"/></filter>`;
}
