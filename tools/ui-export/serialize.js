// DOM subtree to one standalone SVG, for Figma. A browser script with no dependencies: the driver (export-ui.mjs) injects it
// into the page, and the test loads it into a fixture page. It reads the live DOM, never the source, so a restyle needs no change here.
//
//   const svg = await window.pmsUiExport.serialize(element, { name: 'Goals', bounds: undefined });
//
// What it writes, in the order the page paints:
//   * boxes   a <rect> (or a <path> for unequal corners) for each element with a background, border or shadow
//   * text    one <text> per run of text, one <tspan x y> per visual line, set in `fontFamily` (Manrope), so it stays an editable
//             text layer in Figma; baselines come from the font's measured ascent
//   * svg     inline <svg> copied in place (icons, charts) with the page's computed paint resolved onto each shape
//   * images  <img> and CSS background images as data-URI <image>
//   * clips   overflow: hidden and rounded clipping as <clipPath>
//   * names   elements with data-component become <g id="Component / variant">; landmarks and labelled regions get readable ids
// Skipped: display: none, visibility: hidden, opacity 0, [data-staging-only], visually hidden text and anything wholly outside the bounds.
(function install(root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const DEFAULTS = {
    fontFamily: 'Manrope', // Figma ships Manrope, so text set in it stays editable after import
    weightRange: [200, 800], // Manrope's static instances
    bounds: undefined, // {left, top, width, height} in viewport pixels; defaults to the root's box
    name: undefined, // id of the outermost <g>
    background: undefined, // CSS colour painted first; for a whole page, its canvas colour
    variantAttrs: ['data-variant', 'data-kind', 'data-tone', 'data-status', 'data-state', 'data-direction'],
    shadows: true,
  };
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'OPTION', 'OPTGROUP', 'DATALIST', 'IFRAME', 'OBJECT', 'EMBED', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK', 'MAP', 'AREA']);
  const ROLE_NAMES = {
    banner: 'Header', navigation: 'Navigation', main: 'Main', complementary: 'Sidebar', contentinfo: 'Footer', dialog: 'Dialog', alertdialog: 'Dialog',
    menu: 'Menu', menubar: 'Menu bar', listbox: 'List box', tablist: 'Tabs', tabpanel: 'Tab panel', tooltip: 'Tooltip', toolbar: 'Toolbar', grid: 'Grid',
    table: 'Table', treegrid: 'Table', tree: 'Tree', region: 'Region', form: 'Form', search: 'Search', status: 'Status', alert: 'Alert', radiogroup: 'Radio group',
    row: 'Row', rowgroup: 'Row group',
  };
  const TAG_NAMES = { HEADER: 'Header', NAV: 'Navigation', MAIN: 'Main', ASIDE: 'Sidebar', FOOTER: 'Footer', FORM: 'Form', DIALOG: 'Dialog', TABLE: 'Table', THEAD: 'Table header', TBODY: 'Table body', TR: 'Row' };

  // ---------------------------------------------------------------------------------------------------------------- helpers
  const num = (v) => {
    const r = Math.round(v * 100) / 100;
    return Object.is(r, -0) ? '0' : String(r);
  };
  const esc = (s) =>
    String(s)
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const px = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const titleCase = (s) => {
    const words = String(s).replace(/[-_]+/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
  };
  /** A CSS-module class such as `_card_zb42v_13` or `card_abc12` reads as `card`; anything else is dropped. */
  const readableClass = (el) => {
    const raw = typeof el.className === 'string' ? el.className : '';
    for (const c of raw.split(/\s+/)) {
      const m = /^_?([a-zA-Z][a-zA-Z0-9]*)_[a-z0-9]{4,}(?:_\d+)?$/.exec(c);
      if (m && m[1]) return m[1].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    }
    return '';
  };

  function createState(doc, win, opts) {
    const canvas = doc.createElement('canvas');
    return {
      doc,
      win,
      opts,
      ctx: canvas.getContext('2d'),
      defs: [],
      uid: 0,
      images: new Map(), // url -> placeholder token
      pending: [], // [token, url]
      ascents: new Map(),
      colorCache: new Map(),
      shadowSeq: 0,
      bounds: null,
    };
  }

  // ---------------------------------------------------------------------------------------------------------------- colour
  function parseColor(st, value) {
    if (!value) return { r: 0, g: 0, b: 0, a: 0 };
    const hit = st.colorCache.get(value);
    if (hit) return hit;
    let out;
    let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(value);
    if (m) {
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      out = { r: +m[1], g: +m[2], b: +m[3], a };
    } else if (value === 'transparent') {
      out = { r: 0, g: 0, b: 0, a: 0 };
    } else if ((m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(value))) {
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      out = { r: Math.round(+m[1] * 255), g: Math.round(+m[2] * 255), b: Math.round(+m[3] * 255), a };
    } else {
      // oklch(), lab(), color-mix() and the like: let a canvas convert it to sRGB
      const c = st.doc.createElement('canvas');
      c.width = c.height = 1;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.clearRect(0, 0, 1, 1);
      x.fillStyle = '#000';
      x.fillStyle = value;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      out = { r: d[0], g: d[1], b: d[2], a: (d[3] ?? 0) / 255 };
    }
    st.colorCache.set(value, out);
    return out;
  }
  const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  const hex = (c) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  /** ` fill="#rrggbb" fill-opacity=".5"` for a colour, with the attribute names given. */
  function paintAttrs(c, fillName, opacityName) {
    let s = ` ${fillName}="${hex(c)}"`;
    if (c.a < 0.995) s += ` ${opacityName}="${num(c.a)}"`;
    return s;
  }

  // ---------------------------------------------------------------------------------------------------------------- geometry
  function radii(cs, w, h) {
    const corner = (name) => {
      const parts = cs.getPropertyValue(name).trim().split(/\s+/);
      const one = (p, ref) => (p.endsWith('%') ? (parseFloat(p) / 100) * ref : px(p));
      const rx = one(parts[0] ?? '0', w);
      const ry = parts[1] !== undefined ? one(parts[1], h) : parts[0] !== undefined && parts[0].endsWith('%') ? one(parts[0], h) : rx;
      return { rx, ry };
    };
    const tl = corner('border-top-left-radius');
    const tr = corner('border-top-right-radius');
    const br = corner('border-bottom-right-radius');
    const bl = corner('border-bottom-left-radius');
    const f = Math.min(
      1,
      tl.rx + tr.rx > 0 ? w / (tl.rx + tr.rx) : 1,
      bl.rx + br.rx > 0 ? w / (bl.rx + br.rx) : 1,
      tl.ry + bl.ry > 0 ? h / (tl.ry + bl.ry) : 1,
      tr.ry + br.ry > 0 ? h / (tr.ry + br.ry) : 1,
    );
    const s = (c) => ({ rx: c.rx * f, ry: c.ry * f });
    return { tl: s(tl), tr: s(tr), br: s(br), bl: s(bl) };
  }
  const hasRadius = (r) => [r.tl, r.tr, r.br, r.bl].some((c) => c.rx > 0.01 || c.ry > 0.01);
  const uniformRadius = (r) => {
    const a = r.tl;
    return [r.tr, r.br, r.bl].every((c) => Math.abs(c.rx - a.rx) < 0.01 && Math.abs(c.ry - a.ry) < 0.01);
  };
  const shrink = (r, d) => {
    const s = (c) => ({ rx: Math.max(0, c.rx - d), ry: Math.max(0, c.ry - d) });
    return { tl: s(r.tl), tr: s(r.tr), br: s(r.br), bl: s(r.bl) };
  };
  /** A rectangle with these corners, as the element and the attributes it needs: <rect rx ry> when the corners agree, else a <path>. */
  function shapeTag(x, y, w, h, r) {
    if (!hasRadius(r)) return `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"`;
    if (uniformRadius(r)) {
      const rx = r.tl.rx;
      const ry = r.tl.ry;
      return `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(rx)}"${Math.abs(rx - ry) > 0.01 ? ` ry="${num(ry)}"` : ''}`;
    }
    const { tl, tr, br, bl } = r;
    const d =
      `M${num(x + tl.rx)} ${num(y)}H${num(x + w - tr.rx)}A${num(tr.rx)} ${num(tr.ry)} 0 0 1 ${num(x + w)} ${num(y + tr.ry)}` +
      `V${num(y + h - br.ry)}A${num(br.rx)} ${num(br.ry)} 0 0 1 ${num(x + w - br.rx)} ${num(y + h)}` +
      `H${num(x + bl.rx)}A${num(bl.rx)} ${num(bl.ry)} 0 0 1 ${num(x)} ${num(y + h - bl.ry)}` +
      `V${num(y + tl.ry)}A${num(tl.rx)} ${num(tl.ry)} 0 0 1 ${num(x + tl.rx)} ${num(y)}Z`;
    return `<path d="${d}"`;
  }

  // ---------------------------------------------------------------------------------------------------------------- fonts
  const weightOf = (st, cs) => {
    const [lo, hi] = st.opts.weightRange;
    const w = Math.round(parseFloat(cs.fontWeight) / 100) * 100;
    return Math.max(lo, Math.min(hi, Number.isFinite(w) ? w : 400));
  };
  /**
   * Ascent and descent of a font as the page lays it out, measured once per font: a text span next to an empty inline-block, whose
   * bottom edge sits on the baseline. A text range's client rect starts at the top of the font's ascent, so baseline = rect.top + ascent.
   */
  function metricsFor(st, cs) {
    const key = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily, cs.fontStretch, cs.fontVariationSettings].join('|');
    const hit = st.ascents.get(key);
    if (hit) return hit;
    const probe = st.doc.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;left:0;top:0;visibility:hidden;white-space:nowrap;margin:0;padding:0;border:0;line-height:normal;letter-spacing:normal;text-transform:none;' +
      `font-style:${cs.fontStyle};font-weight:${cs.fontWeight};font-size:${cs.fontSize};font-family:${cs.fontFamily};font-stretch:${cs.fontStretch};font-variation-settings:${cs.fontVariationSettings};`;
    const text = st.doc.createElement('span');
    text.textContent = 'Hxg';
    const base = st.doc.createElement('span');
    base.style.cssText = 'display:inline-block;width:0;height:0;';
    probe.append(text, base);
    st.doc.body.appendChild(probe);
    const range = st.doc.createRange();
    range.selectNodeContents(text);
    const rect = range.getBoundingClientRect();
    const baseline = base.getBoundingClientRect().bottom;
    probe.remove();
    const m = { ascent: baseline - rect.top, descent: rect.bottom - baseline };
    st.ascents.set(key, m);
    return m;
  }
  function measureWidth(st, cs, text) {
    st.ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return st.ctx.measureText(text).width;
  }

  // ---------------------------------------------------------------------------------------------------------------- naming
  function variantOf(st, el) {
    for (const a of st.opts.variantAttrs) {
      const v = el.getAttribute(a);
      if (v) return v;
    }
    return '';
  }
  function labelText(el) {
    const direct = el.getAttribute('aria-label');
    if (direct) return direct;
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by
        .split(/\s+/)
        .map((id) => el.ownerDocument.getElementById(id)?.textContent?.trim() ?? '')
        .filter(Boolean)
        .join(' ');
      if (t) return t;
    }
    return '';
  }
  /** The layer name for an element, or '' when it is not worth a group of its own. */
  function layerName(st, el) {
    const comp = el.getAttribute('data-component');
    if (comp) {
      const v = variantOf(st, el);
      return v ? `${titleCase(comp)} / ${v}` : titleCase(comp);
    }
    const part = el.getAttribute('data-part');
    if (part) return titleCase(part);
    const role = el.getAttribute('role');
    const label = labelText(el).replace(/\s+/g, ' ').slice(0, 48);
    const kind = (role && ROLE_NAMES[role]) || TAG_NAMES[el.tagName] || (el.tagName === 'SECTION' && label ? 'Section' : '') || '';
    if (!kind) return '';
    return label && kind !== 'Row' ? `${kind} / ${label}` : kind;
  }
  const attrSafe = (s) => esc(s).replace(/[\r\n\t]+/g, ' ');

  // ---------------------------------------------------------------------------------------------------------------- images
  function imageHref(st, url) {
    if (url.startsWith('data:')) return url;
    let tok = st.images.get(url);
    if (!tok) {
      tok = `\u0001IMG${st.images.size}\u0001`;
      st.images.set(url, tok);
      st.pending.push([tok, url]);
    }
    return tok;
  }
  async function resolveImages(st, svg) {
    const done = await Promise.all(
      st.pending.map(async ([tok, url]) => {
        try {
          const res = await fetch(url);
          const blob = await res.blob();
          const data = await new Promise((ok, fail) => {
            const fr = new FileReader();
            fr.onload = () => ok(String(fr.result));
            fr.onerror = () => fail(fr.error);
            fr.readAsDataURL(blob);
          });
          return [tok, data];
        } catch {
          return [tok, 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='];
        }
      }),
    );
    let out = svg;
    for (const [tok, data] of done) out = out.split(tok).join(data);
    return out;
  }
  function alignOf(pos) {
    // object-position / background-position as "x y" in px or %, reduced to the nearest of start, middle, end
    const [px0, py0] = String(pos || '50% 50%').split(/\s+/);
    const pick = (p, min, mid, max) => {
      const v = p && p.endsWith('%') ? parseFloat(p) : 50;
      return v < 25 ? min : v > 75 ? max : mid;
    };
    return `x${pick(px0, 'Min', 'Mid', 'Max')}Y${pick(py0, 'Min', 'Mid', 'Max')}`;
  }

  // ---------------------------------------------------------------------------------------------------------------- main
  async function serialize(rootEl, options) {
    const opts = { ...DEFAULTS, ...(options ?? {}) };
    const doc = rootEl.ownerDocument;
    const win = doc.defaultView;
    const st = createState(doc, win, opts);
    const rr = opts.bounds ?? rootEl.getBoundingClientRect();
    st.bounds = { left: rr.left, top: rr.top, right: rr.left + rr.width, bottom: rr.top + rr.height };
    const W = Math.max(1, Math.round(rr.width));
    const H = Math.max(1, Math.round(rr.height));
    st.ox = rr.left;
    st.oy = rr.top;

    const body = [];
    let bg = opts.background;
    if (bg === undefined && (rootEl === doc.documentElement || rootEl === doc.body)) {
      for (const e of [doc.body, doc.documentElement]) {
        const c = parseColor(st, win.getComputedStyle(e).backgroundColor);
        if (c.a > 0) {
          bg = win.getComputedStyle(e).backgroundColor;
          break;
        }
      }
    }
    if (bg) {
      const c = parseColor(st, bg);
      if (c.a > 0) body.push(`<rect id="Page background" width="${W}" height="${H}"${paintAttrs(c, 'fill', 'fill-opacity')}/>`);
    }
    walkElement(st, rootEl, body, { isRoot: true });

    const defs = st.defs.length ? `<defs>${st.defs.join('')}</defs>` : '';
    const inner = body.join('');
    const wrapped = opts.name ? `<g id="${attrSafe(opts.name)}">${inner}</g>` : inner;
    const svg =
      `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="${NS}" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `${opts.name ? `<title>${esc(opts.name)}</title>` : ''}${defs}${wrapped}</svg>\n`;
    return resolveImages(st, svg);
  }

  const inBounds = (st, r) => r.right > st.bounds.left && r.left < st.bounds.right && r.bottom > st.bounds.top && r.top < st.bounds.bottom;
  const X = (st, v) => v - st.ox;
  const Y = (st, v) => v - st.oy;

  function isVisuallyHidden(cs, rect) {
    if (/^rect\(\s*0(px)?[, ]\s*0(px)?[, ]\s*0(px)?[, ]\s*0(px)?\s*\)$/.test(cs.clip)) return true;
    if (/inset\(\s*50%\s*\)/.test(cs.clipPath)) return true;
    return rect.width <= 1 && rect.height <= 1 && (cs.overflow === 'hidden' || cs.overflowX === 'hidden') && cs.position === 'absolute';
  }

  function walkElement(st, el, out, flags) {
    const cs = st.win.getComputedStyle(el);
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-staging-only')) return;
    if (cs.display === 'none') return;
    if (parseFloat(cs.opacity) === 0) return;
    if (el.tagName.toLowerCase() === 'svg') {
      emitInlineSvg(st, el, cs, out);
      return;
    }
    const contents = cs.display === 'contents';
    const rect = el.getBoundingClientRect();
    if (!contents && isVisuallyHidden(cs, rect)) return;

    const opacity = parseFloat(cs.opacity);
    const name = flags.isRoot && st.opts.name ? '' : layerName(st, el);
    const parts = [];
    const visible = cs.visibility === 'visible';
    const onScreen = !contents && inBounds(st, rect) && (rect.width > 0 || rect.height > 0);

    // the page's canvas colour is the export's first rect, so html and body draw no box of their own
    if (visible && onScreen && el.tagName !== 'HTML' && el.tagName !== 'BODY') emitBox(st, el, cs, rect, name, parts);
    if (visible && onScreen) emitPseudo(st, el, cs, rect, '::before', parts);

    // children, clipped when the element clips them
    const kids = [];
    const clip = !contents && !flags.isRoot && clipFor(st, el, cs, rect);
    if (visible && onScreen) emitControlText(st, el, cs, rect, kids);
    const nodes = orderedChildren(st, el);
    for (const n of nodes) {
      if (n.nodeType === 3) {
        if (cs.visibility === 'visible') emitText(st, n, cs, kids);
      } else if (n.nodeType === 1) {
        walkElement(st, n, kids, {});
      }
    }
    if (visible && onScreen) emitPseudo(st, el, cs, rect, '::after', kids);
    if (clip === 'none') kids.length = 0; // a clipping box with no area shows nothing
    if (clip && clip !== 'none' && kids.length) parts.push(`<g clip-path="url(#${clip})">${kids.join('')}</g>`);
    else parts.push(...kids);

    if (!parts.length) return;
    const inner = parts.join('');
    const attrs = [];
    if (opacity < 0.995) attrs.push(`opacity="${num(opacity)}"`);
    if (name) {
      out.push(`<g id="${attrSafe(name)}"${attrs.length ? ` ${attrs.join(' ')}` : ''}>${inner}</g>`);
    } else if (attrs.length) {
      out.push(`<g ${attrs.join(' ')}>${inner}</g>`);
    } else {
      out.push(inner);
    }
  }

  function orderedChildren(st, el) {
    let nodes = Array.from(el.childNodes);
    // a closed <details> shows its summary only
    if (el.tagName === 'DETAILS' && !el.open) nodes = nodes.filter((n) => n.nodeType === 1 && n.tagName === 'SUMMARY');
    if (!nodes.some((n) => n.nodeType === 1)) return nodes;
    const keys = nodes.map((n) => {
      if (n.nodeType !== 1) return 0;
      const cs = st.win.getComputedStyle(n);
      return cs.position !== 'static' ? (Number.isFinite(parseInt(cs.zIndex, 10)) ? parseInt(cs.zIndex, 10) : 0) : 0;
    });
    if (keys.every((k) => k === 0)) return nodes;
    return nodes.map((n, i) => ({ n, i, k: keys[i] })).sort((a, b) => a.k - b.k || a.i - b.i).map((e) => e.n);
  }

  // ---------------------------------------------------------------------------------------------------------------- boxes
  function clipFor(st, el, cs, rect) {
    const clipsX = cs.overflowX !== 'visible';
    const clipsY = cs.overflowY !== 'visible';
    if (!clipsX && !clipsY) return null;
    if (rect.width <= 0 || rect.height <= 0) return 'none';
    const r = radii(cs, rect.width, rect.height);
    const overflowing = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    if (!overflowing && !hasRadius(r)) return null;
    const bl = px(cs.borderLeftWidth);
    const br = px(cs.borderRightWidth);
    const bt = px(cs.borderTopWidth);
    const bb = px(cs.borderBottomWidth);
    const x = X(st, rect.left) + bl;
    const y = Y(st, rect.top) + bt;
    const w = rect.width - bl - br;
    const h = rect.height - bt - bb;
    const id = `clip-${++st.uid}`;
    const inner = hasRadius(r) ? shrink(r, Math.max(bl, bt)) : r;
    st.defs.push(`<clipPath id="${id}">${shapeTag(x, y, w, h, inner)}/></clipPath>`);
    return id;
  }

  function parseShadows(st, value) {
    if (!value || value === 'none') return [];
    // split on commas outside parentheses
    const layers = [];
    let depth = 0;
    let cur = '';
    for (const ch of value) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        layers.push(cur);
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) layers.push(cur);
    return layers
      .map((l) => {
        const inset = /\binset\b/.test(l);
        const colorMatch = /(rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|#[0-9a-f]{3,8})/i.exec(l);
        const nums = l.replace(colorMatch ? colorMatch[0] : '', '').replace('inset', '').trim().split(/\s+/).map(px);
        return { inset, color: parseColor(st, colorMatch ? colorMatch[0] : 'rgb(0, 0, 0)'), x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0 };
      })
      .filter((s) => s.color.a > 0);
  }

  /** A Figma-style drop-shadow filter for these layers around a box; returns its id. */
  function shadowFilter(st, layers, x, y, w, h) {
    const id = `shadow-${++st.shadowSeq}`;
    let pad = 0;
    for (const s of layers) pad = Math.max(pad, Math.abs(s.x) + Math.abs(s.y) + s.blur * 2 + Math.max(0, s.spread));
    pad = Math.ceil(pad) + 2;
    let f = `<filter id="${id}" x="${num(x - pad)}" y="${num(y - pad)}" width="${num(w + pad * 2)}" height="${num(h + pad * 2)}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">`;
    f += '<feFlood flood-opacity="0" result="BackgroundImageFix"/>';
    let prev = 'BackgroundImageFix';
    layers.forEach((s, i) => {
      const c = s.color;
      f +=
        '<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>' +
        `<feOffset dx="${num(s.x)}" dy="${num(s.y)}"/><feGaussianBlur stdDeviation="${num(s.blur / 2)}"/>` +
        '<feComposite in2="hardAlpha" operator="out"/>' +
        `<feColorMatrix type="matrix" values="0 0 0 0 ${num(c.r / 255)} 0 0 0 0 ${num(c.g / 255)} 0 0 0 0 ${num(c.b / 255)} 0 0 0 ${num(c.a)} 0"/>` +
        `<feBlend mode="normal" in2="${prev}" result="effect${i + 1}"/>`;
      prev = `effect${i + 1}`;
    });
    f += `<feBlend mode="normal" in="SourceGraphic" in2="${prev}" result="shape"/></filter>`;
    st.defs.push(f);
    return id;
  }

  function emitBox(st, el, cs, rect, name, out) {
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;
    const x = X(st, rect.left);
    const y = Y(st, rect.top);
    const label = name || readableClass(el);
    const idAttr = (suffix) => (label ? ` id="${attrSafe(`${label} ${suffix}`)}"` : '');
    const fill = parseColor(st, cs.backgroundColor);
    const r = radii(cs, w, h);
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => {
      const bw = px(cs[`border${s}Width`]);
      const style = cs[`border${s}Style`];
      const color = parseColor(st, cs[`border${s}Color`]);
      return { s, bw: style === 'none' || style === 'hidden' ? 0 : bw, style, color };
    });
    const hasBorder = sides.some((s) => s.bw > 0 && s.color.a > 0);
    const uniformBorder =
      hasBorder &&
      sides.every((s) => Math.abs(s.bw - sides[0].bw) < 0.01 && s.style === sides[0].style && s.color.r === sides[0].color.r && s.color.g === sides[0].color.g && s.color.b === sides[0].color.b && s.color.a === sides[0].color.a);
    const allShadows = st.opts.shadows ? parseShadows(st, cs.boxShadow) : [];
    const shadows = allShadows.filter((s) => !s.inset);
    const insets = allShadows.filter((s) => s.inset && s.blur === 0);
    const bgImage = cs.backgroundImage !== 'none' ? cs.backgroundImage : '';

    // outset spread-only shadows (focus rings) are a stroked rect; blurred ones are a filter on the box
    const rings = shadows.filter((s) => s.blur === 0 && s.spread > 0);
    const soft = shadows.filter((s) => s.blur > 0);
    for (const s of rings) {
      const hs = s.spread / 2;
      out.push(`${shapeTag(x + s.x - hs, y + s.y - hs, w + s.spread, h + s.spread, grow(r, hs))}${idAttr('ring')} fill="none" stroke="${hex(s.color)}"${s.color.a < 0.995 ? ` stroke-opacity="${num(s.color.a)}"` : ''} stroke-width="${num(s.spread)}"/>`);
    }

    const filter = soft.length && (fill.a > 0 || uniformBorder) ? ` filter="url(#${shadowFilter(st, soft, x, y, w, h)})"` : '';
    if (fill.a > 0 || uniformBorder || filter) {
      if (uniformBorder) {
        const bw = sides[0].bw;
        const dash = sides[0].style === 'dashed' ? ` stroke-dasharray="${num(bw * 3)} ${num(bw * 3)}"` : sides[0].style === 'dotted' ? ` stroke-dasharray="${num(bw)} ${num(bw)}"` : '';
        const tag = shapeTag(x + bw / 2, y + bw / 2, w - bw, h - bw, shrink(r, bw / 2));
        out.push(`${tag}${idAttr('background')}${fill.a > 0 ? paintAttrs(fill, 'fill', 'fill-opacity') : ' fill="none"'} stroke="${hex(sides[0].color)}"${sides[0].color.a < 0.995 ? ` stroke-opacity="${num(sides[0].color.a)}"` : ''} stroke-width="${num(bw)}"${dash}${filter}/>`);
      } else if (fill.a > 0 || filter) {
        out.push(`${shapeTag(x, y, w, h, r)}${idAttr('background')}${fill.a > 0 ? paintAttrs(fill, 'fill', 'fill-opacity') : ' fill="none"'}${filter}/>`);
      }
    }
    if (bgImage) emitBackgroundImage(st, el, cs, bgImage, x, y, w, h, r, label, out);
    if (hasBorder && !uniformBorder) {
      for (const s of sides) {
        if (s.bw <= 0 || s.color.a <= 0) continue;
        const rect2 =
          s.s === 'Top' ? [x, y, w, s.bw] : s.s === 'Bottom' ? [x, y + h - s.bw, w, s.bw] : s.s === 'Left' ? [x, y, s.bw, h] : [x + w - s.bw, y, s.bw, h];
        out.push(`<rect x="${num(rect2[0])}" y="${num(rect2[1])}" width="${num(rect2[2])}" height="${num(rect2[3])}"${idAttr(`${s.s.toLowerCase()} border`)}${paintAttrs(s.color, 'fill', 'fill-opacity')}/>`);
      }
    }
    for (const s of insets) {
      // a hard inset shadow is the padding box minus the same box moved and shrunk: a strip along an edge (the nav's active marker)
      const bl = px(cs.borderLeftWidth);
      const bt = px(cs.borderTopWidth);
      const px0 = x + bl;
      const py0 = y + bt;
      const pw = w - bl - px(cs.borderRightWidth);
      const ph = h - bt - px(cs.borderBottomWidth);
      const clip = clipRound(st, px0, py0, pw, ph, shrink(r, Math.max(bl, bt)));
      const ix = px0 + s.spread + s.x;
      const iy = py0 + s.spread + s.y;
      const d = `M${num(px0)} ${num(py0)}h${num(pw)}v${num(ph)}h${num(-pw)}ZM${num(ix)} ${num(iy)}h${num(pw - s.spread * 2)}v${num(ph - s.spread * 2)}h${num(-(pw - s.spread * 2))}Z`;
      out.push(`<g clip-path="url(#${clip})"><path${idAttr('inset shadow')} d="${d}" fill-rule="evenodd"${paintAttrs(s.color, 'fill', 'fill-opacity')}/></g>`);
    }
    const ow = px(cs.outlineWidth);
    if (cs.outlineStyle !== 'none' && ow > 0) {
      const oc = parseColor(st, cs.outlineColor);
      if (oc.a > 0) {
        const off = px(cs.outlineOffset) + ow / 2;
        out.push(`${shapeTag(x - off, y - off, w + off * 2, h + off * 2, grow(r, off))}${idAttr('outline')} fill="none" stroke="${hex(oc)}"${oc.a < 0.995 ? ` stroke-opacity="${num(oc.a)}"` : ''} stroke-width="${num(ow)}"/>`);
      }
    }
    if (el.tagName === 'IMG') emitImgElement(st, el, cs, rect, r, label, out);
    if (el.tagName === 'CANVAS') emitCanvas(st, el, cs, rect, label, out);
  }
  const grow = (r, d) => {
    const s = (c) => ({ rx: c.rx > 0 ? c.rx + d : 0, ry: c.ry > 0 ? c.ry + d : 0 });
    return { tl: s(r.tl), tr: s(r.tr), br: s(r.br), bl: s(r.bl) };
  };

  function emitCanvas(st, el, cs, rect, label, out) {
    try {
      const href = el.toDataURL('image/png');
      const bl = px(cs.borderLeftWidth);
      const bt = px(cs.borderTopWidth);
      out.push(`<image${label ? ` id="${attrSafe(`${label} canvas`)}"` : ''} x="${num(X(st, rect.left) + bl + px(cs.paddingLeft))}" y="${num(Y(st, rect.top) + bt + px(cs.paddingTop))}" width="${num(el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight))}" height="${num(el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom))}" preserveAspectRatio="none" href="${href}"/>`);
    } catch {
      /* a tainted canvas has nothing to export */
    }
  }

  function emitImgElement(st, el, cs, rect, r, label, out) {
    const url = el.currentSrc || el.src;
    if (!url) return;
    const bl = px(cs.borderLeftWidth);
    const bt = px(cs.borderTopWidth);
    const x = X(st, rect.left) + bl + px(cs.paddingLeft);
    const y = Y(st, rect.top) + bt + px(cs.paddingTop);
    const w = rect.width - bl - px(cs.borderRightWidth) - px(cs.paddingLeft) - px(cs.paddingRight);
    const h = rect.height - bt - px(cs.borderBottomWidth) - px(cs.paddingTop) - px(cs.paddingBottom);
    const fit = cs.objectFit;
    const align = alignOf(cs.objectPosition);
    let par = 'none';
    if (fit === 'contain' || fit === 'scale-down' || fit === 'none') par = `${align} meet`;
    else if (fit === 'cover') par = `${align} slice`;
    const clip = fit === 'cover' || fit === 'none' || hasRadius(r) ? clipRound(st, X(st, rect.left), Y(st, rect.top), rect.width, rect.height, r) : null;
    const tag = `<image${label ? ` id="${attrSafe(`${label} image`)}"` : ''} x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" preserveAspectRatio="${par}" href="${imageHref(st, url)}"/>`;
    out.push(clip ? `<g clip-path="url(#${clip})">${tag}</g>` : tag);
  }
  function clipRound(st, x, y, w, h, r) {
    const id = `clip-${++st.uid}`;
    st.defs.push(`<clipPath id="${id}">${shapeTag(x, y, w, h, r)}/></clipPath>`);
    return id;
  }

  /** Top-level comma split: "a, rgb(1, 2, 3) 4px, b" is three items. */
  function splitTop(value) {
    const parts = [];
    let depth = 0;
    let cur = '';
    for (const ch of value) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  /**
   * Background layers, painted bottom layer first: images and linear gradients with their size, position and attachment. `local`
   * layers (the scrolling-shadow trick) are placed against the element's scrolled content. A repeat becomes one tile.
   */
  function emitBackgroundImage(st, el, cs, image, x, y, w, h, r, label, out) {
    const layers = splitTop(image);
    const at = (list, i) => list[i % list.length] ?? '';
    const sizes = splitTop(cs.backgroundSize);
    const posX = splitTop(cs.backgroundPositionX);
    const posY = splitTop(cs.backgroundPositionY);
    const attach = splitTop(cs.backgroundAttachment);
    const bl = px(cs.borderLeftWidth);
    const bt = px(cs.borderTopWidth);
    const pad = { x: x + bl, y: y + bt, w: w - bl - px(cs.borderRightWidth), h: h - bt - px(cs.borderBottomWidth) };
    const clip = clipRound(st, x, y, w, h, r);
    const tiles = [];
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      const local = at(attach, i) === 'local';
      const area = local ? { x: pad.x - el.scrollLeft, y: pad.y - el.scrollTop, w: Math.max(pad.w, el.scrollWidth), h: Math.max(pad.h, el.scrollHeight) } : pad;
      const size = at(sizes, i).split(/\s+/);
      const dim = (tok, full) => (tok === undefined || tok === 'auto' ? full : tok.endsWith('%') ? (parseFloat(tok) / 100) * full : px(tok));
      let tw = area.w;
      let th = area.h;
      const url = /^url\((["']?)(.*?)\1\)$/.exec(layer);
      if (size[0] === 'cover' || size[0] === 'contain') {
        tw = area.w;
        th = area.h;
      } else {
        tw = dim(size[0], area.w);
        th = dim(size[1], area.h);
      }
      const place = (tok, space) => (tok.endsWith('%') ? ((area[space === 'x' ? 'w' : 'h'] - (space === 'x' ? tw : th)) * parseFloat(tok)) / 100 : px(tok));
      const tx = area.x + place(at(posX, i), 'x');
      const ty = area.y + place(at(posY, i), 'y');
      if (url && url[2]) {
        const par = size[0] === 'cover' ? `${alignOf(`${at(posX, i)} ${at(posY, i)}`)} slice` : size[0] === 'contain' ? `${alignOf(`${at(posX, i)} ${at(posY, i)}`)} meet` : 'none';
        tiles.push(`<image${label ? ` id="${attrSafe(`${label} background image`)}"` : ''} x="${num(tx)}" y="${num(ty)}" width="${num(tw)}" height="${num(th)}" preserveAspectRatio="${par}" href="${imageHref(st, url[2])}"/>`);
      } else if (/^(repeating-)?linear-gradient\(/.test(layer)) {
        const fill = gradientFill(st, layer, tx, ty, tw, th);
        if (fill) tiles.push(`<rect${label ? ` id="${attrSafe(`${label} gradient`)}"` : ''} x="${num(tx)}" y="${num(ty)}" width="${num(tw)}" height="${num(th)}" fill="${fill.fill}"${fill.opacity ? ` fill-opacity="${fill.opacity}"` : ''}/>`);
      }
    }
    if (tiles.length) out.push(`<g clip-path="url(#${clip})">${tiles.join('')}</g>`);
  }

  /** A linear gradient as an SVG fill: a plain colour when all stops agree, else a gradient in defs. Transparent stops borrow their neighbour's colour, as CSS blends premultiplied. */
  function gradientFill(st, image, x, y, w, h) {
    const parts = splitTop(image.slice(image.indexOf('(') + 1, image.lastIndexOf(')')));
    let angle = 180;
    const first = parts[0] ?? '';
    if (/^-?[\d.]+deg$/.test(first)) {
      angle = parseFloat(first);
      parts.shift();
    } else if (/^to /.test(first)) {
      const t = first.replace('to ', '');
      angle = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 }[t] ?? 180;
      parts.shift();
    }
    const rad = (angle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const len = Math.abs(w * dx) + Math.abs(h * dy) || 1;
    const stops = [];
    for (const p of parts) {
      const m = /^(.*?)((?:\s+-?[\d.]+(?:%|px))+)?$/.exec(p);
      if (!m) return null;
      const color = parseColor(st, m[1].trim());
      const poss = (m[2] ?? '').trim().split(/\s+/).filter(Boolean).map((t) => (t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t) / len));
      if (poss.length === 0) stops.push({ color, pos: null });
      for (const pos of poss) stops.push({ color, pos });
    }
    if (stops.length < 2) return null;
    stops.forEach((s, i) => {
      if (s.pos === null) s.pos = i / (stops.length - 1);
    });
    if (stops.every((s) => s.color.r === stops[0].color.r && s.color.g === stops[0].color.g && s.color.b === stops[0].color.b && s.color.a === stops[0].color.a)) {
      return stops[0].color.a > 0 ? { fill: hex(stops[0].color), opacity: stops[0].color.a < 0.995 ? num(stops[0].color.a) : '' } : null;
    }
    stops.forEach((s, i) => {
      if (s.color.a > 0) return;
      const near = stops.slice(0, i).reverse().find((o) => o.color.a > 0) ?? stops.slice(i + 1).find((o) => o.color.a > 0);
      if (near) s.color = { r: near.color.r, g: near.color.g, b: near.color.b, a: 0 };
    });
    const cx = x + w / 2;
    const cy = y + h / 2;
    const id = `grad-${++st.uid}`;
    st.defs.push(
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - (dx * len) / 2)}" y1="${num(cy - (dy * len) / 2)}" x2="${num(cx + (dx * len) / 2)}" y2="${num(cy + (dy * len) / 2)}">` +
        stops.map((s) => `<stop offset="${num(Math.max(0, Math.min(1, s.pos)))}" stop-color="${hex(s.color)}"${s.color.a < 0.995 ? ` stop-opacity="${num(s.color.a)}"` : ''}/>`).join('') +
        '</linearGradient>',
    );
    return { fill: `url(#${id})`, opacity: '' };
  }

  /** ::before and ::after that are absolutely positioned boxes (dots, ticks, bars): their size comes from the computed style. */
  function emitPseudo(st, el, cs, rect, which, out) {
    const ps = st.win.getComputedStyle(el, which);
    if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.position !== 'absolute') return;
    if (ps.visibility !== 'visible' || parseFloat(ps.opacity) === 0) return;
    const w = px(ps.width);
    const h = px(ps.height);
    if (w <= 0 || h <= 0) return;
    const bl = px(cs.borderLeftWidth);
    const bt = px(cs.borderTopWidth);
    const left = ps.left !== 'auto' ? px(ps.left) : ps.right !== 'auto' ? el.clientWidth - px(ps.right) - w : 0;
    const top = ps.top !== 'auto' ? px(ps.top) : ps.bottom !== 'auto' ? el.clientHeight - px(ps.bottom) - h : 0;
    const x = X(st, rect.left) + bl + left - el.scrollLeft;
    const y = Y(st, rect.top) + bt + top - el.scrollTop;
    const fill = parseColor(st, ps.backgroundColor);
    const bw = px(ps.borderTopWidth);
    const bc = parseColor(st, ps.borderTopColor);
    const r = radii(ps, w, h);
    if (fill.a <= 0 && !(bw > 0 && bc.a > 0 && ps.borderTopStyle !== 'none')) return;
    const stroke = bw > 0 && bc.a > 0 && ps.borderTopStyle !== 'none' ? ` stroke="${hex(bc)}" stroke-width="${num(bw)}"` : '';
    const inset = stroke ? bw / 2 : 0;
    out.push(`${shapeTag(x + inset, y + inset, w - inset * 2, h - inset * 2, shrink(r, inset))} id="${attrSafe(`${readableClass(el) || 'element'} ${which.slice(2)}`)}"${fill.a > 0 ? paintAttrs(fill, 'fill', 'fill-opacity') : ' fill="none"'}${stroke}/>`);
  }

  // ---------------------------------------------------------------------------------------------------------------- text
  function textAttrs(st, cs, metrics) {
    const color = parseColor(st, cs.color);
    let a = ` font-family="${esc(st.opts.fontFamily)}" font-size="${num(px(cs.fontSize))}" font-weight="${weightOf(st, cs)}"`;
    if (cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique')) a += ' font-style="italic"';
    const ls = cs.letterSpacing;
    if (ls !== 'normal' && Math.abs(px(ls)) > 0.001) a += ` letter-spacing="${num(px(ls))}"`;
    a += paintAttrs(color, 'fill', 'fill-opacity');
    const dec = cs.textDecorationLine;
    if (dec && dec !== 'none') a += ` text-decoration="${dec.includes('underline') ? 'underline' : dec.includes('line-through') ? 'line-through' : ''}"`;
    void metrics;
    return a + featureStyle(cs);
  }
  /** Tabular figures and other OpenType features have no SVG attribute; a style keeps them in a browser, and Figma ignores it. */
  function featureStyle(cs) {
    const bits = [];
    if (cs.fontVariantNumeric && cs.fontVariantNumeric !== 'normal') bits.push(`font-variant-numeric:${cs.fontVariantNumeric}`);
    if (cs.fontFeatureSettings && cs.fontFeatureSettings !== 'normal') bits.push(`font-feature-settings:${cs.fontFeatureSettings.replace(/"/g, "'")}`);
    return bits.length ? ` style="${esc(bits.join(';'))}"` : '';
  }
  const transformText = (cs, s) => {
    switch (cs.textTransform) {
      case 'uppercase':
        return s.toUpperCase();
      case 'lowercase':
        return s.toLowerCase();
      case 'capitalize':
        return s.replace(/(^|[\s\-/(])(\p{L})/gu, (_m, p, c) => p + c.toUpperCase());
      default:
        return s;
    }
  };
  function blockAncestor(st, el) {
    let cur = el;
    while (cur && cur !== st.doc.documentElement) {
      const d = st.win.getComputedStyle(cur).display;
      if (!d.startsWith('inline') || d.includes('block') || d.includes('flex') || d.includes('grid')) return cur;
      cur = cur.parentElement;
    }
    return el;
  }

  function emitText(st, node, cs, out) {
    const data = node.data;
    if (!/\S/.test(data)) return;
    const el = node.parentElement;
    if (!el) return;
    const range = st.doc.createRange();
    range.selectNodeContents(node);
    const whole = range.getBoundingClientRect();
    if (!inBounds(st, whole)) return;
    if (cs.opacity === '0') return;

    const metrics = metricsFor(st, cs);
    // each rendered character with its box; collapsed white space has none
    const chars = [];
    for (let i = 0; i < data.length; ) {
      const cp = data.codePointAt(i);
      const len = cp > 0xffff ? 2 : 1;
      range.setStart(node, i);
      range.setEnd(node, i + len);
      const rs = range.getClientRects();
      const r = rs.length ? rs[0] : null;
      if (r && (r.width > 0 || !/\s/.test(data.slice(i, i + len))) && r.height > 0) chars.push({ ch: data.slice(i, i + len), left: r.left, right: r.right, top: r.top, bottom: r.bottom, h: r.height });
      i += len;
    }
    if (!chars.length) return;

    // group into visual lines
    const lines = [];
    for (const c of chars) {
      const last = lines[lines.length - 1];
      if (last && c.top < last.top + last.h * 0.6) last.chars.push(c);
      else lines.push({ top: c.top, h: c.h, chars: [c] });
    }

    // truncation: text-overflow: ellipsis on one line, -webkit-line-clamp on several
    const block = blockAncestor(st, el);
    const bcs = block === el ? cs : st.win.getComputedStyle(block);
    const brect = block.getBoundingClientRect();
    const clipRight = brect.right - px(bcs.borderRightWidth) - px(bcs.paddingRight);
    const ell = '…';
    const clamp = parseInt(bcs.webkitLineClamp, 10);
    const truncates = bcs.textOverflow === 'ellipsis' && bcs.overflowX !== 'visible' && block.scrollWidth > block.clientWidth + 1;
    if (Number.isFinite(clamp) && clamp > 0 && lines.length > clamp) {
      lines.length = clamp;
      const l = lines[clamp - 1];
      const room = clipRight - l.chars[0].left - measureWidth(st, cs, ell);
      while (l.chars.length > 1 && l.chars[l.chars.length - 1].right - l.chars[0].left > room) l.chars.pop();
      l.chars.push({ ch: ell, left: 0, right: 0, top: l.top, h: l.h, bottom: l.top + l.h, synthetic: true });
    } else if (truncates) {
      const ew = measureWidth(st, cs, ell);
      for (const l of lines) {
        if (!l.chars.some((c) => c.right > clipRight + 0.5)) continue;
        l.chars = l.chars.filter((c) => c.right <= clipRight - ew + 0.5);
        if (l.chars.length) l.chars.push({ ch: ell, left: 0, right: 0, top: l.top, h: l.h, bottom: l.top + l.h, synthetic: true });
      }
    }

    const tspans = [];
    for (const l of lines) {
      let text = l.chars.map((c) => c.ch).join('').replace(/^\s+/, '').replace(/\s+$/, '');
      if (!text) continue;
      const first = l.chars.find((c) => !/\s/.test(c.ch) && !c.synthetic) ?? l.chars[0];
      // the line's top is the commonest top among its glyphs, so a fallback glyph's taller box does not move the baseline
      const tops = new Map();
      for (const c of l.chars) if (!c.synthetic) tops.set(Math.round(c.top * 10), (tops.get(Math.round(c.top * 10)) ?? 0) + 1);
      let topKey = Math.round(first.top * 10);
      let best = 0;
      for (const [k, n] of tops) {
        if (n > best) {
          best = n;
          topKey = k;
        }
      }
      text = transformText(cs, text);
      tspans.push(`<tspan x="${num(X(st, first.left))}" y="${num(Y(st, topKey / 10 + metrics.ascent))}">${esc(text)}</tspan>`);
    }
    if (!tspans.length) return;
    const preserve = cs.whiteSpace.startsWith('pre') ? ' xml:space="preserve"' : '';
    out.push(`<text${textAttrs(st, cs, metrics)}${preserve}>${tspans.join('')}</text>`);
  }

  /** What a date or time input shows: the browser formats its value for the page's locale, so do the same. */
  function displayValue(st, type, value) {
    if (!value) return value;
    try {
      const lang = st.doc.documentElement.lang || st.win.navigator.language; // the control formats by the page's language
      if (type === 'date') return new Intl.DateTimeFormat(lang, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
      if (type === 'time') return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(`1970-01-01T${value}`));
      if (type === 'datetime-local') return new Intl.DateTimeFormat(lang, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    } catch {
      /* an unreadable value is shown as it is */
    }
    return value;
  }

  /** The text of an input, textarea or select, which is not a text node in the DOM. */
  function emitControlText(st, el, cs, rect, out) {
    const tag = el.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
    let value;
    let placeholder = false;
    if (tag === 'SELECT') {
      value = el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].text : '';
    } else {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'hidden', 'image'].includes(type)) return;
      value = el.value ?? '';
      if (type === 'password') value = '•'.repeat(value.length);
      value = displayValue(st, type, value);
      if (!value) {
        value = el.getAttribute('placeholder') ?? '';
        placeholder = true;
      }
    }
    if (!value) return;
    let tcs = cs;
    if (placeholder) {
      const ps = st.win.getComputedStyle(el, '::placeholder');
      if (ps && ps.color) {
        tcs = { fontStyle: cs.fontStyle, fontWeight: cs.fontWeight, fontSize: cs.fontSize, fontFamily: cs.fontFamily, fontStretch: cs.fontStretch, fontVariationSettings: cs.fontVariationSettings, letterSpacing: cs.letterSpacing, textDecorationLine: 'none', textTransform: cs.textTransform, color: ps.color, whiteSpace: 'normal' };
      }
    }
    const metrics = metricsFor(st, cs);
    const left = X(st, rect.left) + px(cs.borderLeftWidth) + px(cs.paddingLeft);
    const top = Y(st, rect.top) + px(cs.borderTopWidth) + px(cs.paddingTop);
    const innerH = rect.height - px(cs.borderTopWidth) - px(cs.borderBottomWidth) - px(cs.paddingTop) - px(cs.paddingBottom);
    const lh = cs.lineHeight === 'normal' ? metrics.ascent + metrics.descent : px(cs.lineHeight);
    const rows = tag === 'TEXTAREA' ? value.split('\n') : [value.replace(/\s+/g, ' ')];
    const spans = rows.map((row, i) => {
      const y = tag === 'TEXTAREA' ? top + i * lh + (lh - (metrics.ascent + metrics.descent)) / 2 + metrics.ascent : top + (innerH - (metrics.ascent + metrics.descent)) / 2 + metrics.ascent;
      return `<tspan x="${num(left)}" y="${num(y)}">${esc(transformText(cs, row))}</tspan>`;
    });
    out.push(`<text${textAttrs(st, tcs, metrics)}>${spans.join('')}</text>`);
  }

  // ---------------------------------------------------------------------------------------------------------------- inline <svg>
  const GRAPHICS = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textpath', 'image']);
  const COPY_RAW = new Set(['defs', 'lineargradient', 'radialgradient', 'clippath', 'mask', 'pattern', 'filter', 'marker', 'symbol', 'stop']);
  const DROP_ATTRS = /^(class|style|id|tabindex|focusable|role|xmlns.*|data-.*|aria-.*|xml:space|fill|fill-opacity|fill-rule|clip-rule|stroke|stroke-.*|opacity|font-.*|letter-spacing|text-anchor|text-decoration.*|dominant-baseline|visibility|display|color)$/;

  function emitInlineSvg(st, svg, cs, out) {
    if (cs.visibility !== 'visible') return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || !inBounds(st, rect)) return;
    const prefix = `s${++st.uid}-`;
    const idMap = new Map();
    svg.querySelectorAll('[id]').forEach((n) => idMap.set(n.id, prefix + n.id));
    const rewrite = (v) => v.replace(/url\(["']?#([^)"']+)["']?\)/g, (m, id) => (idMap.has(id) ? `url(#${idMap.get(id)})` : m));

    // the svg's box: from its layout size and CSS transform, or its bounding box when untransformed
    const matrix = cs.transform !== 'none' ? new st.win.DOMMatrix(cs.transform) : null;
    let bx = rect.left;
    let by = rect.top;
    let bw = rect.width;
    let bh = rect.height;
    let tf;
    if (matrix) {
      bw = px(cs.width) || svg.clientWidth || rect.width;
      bh = px(cs.height) || svg.clientHeight || rect.height;
      const o = cs.transformOrigin.split(/\s+/).map(px);
      const ox = o[0] ?? bw / 2;
      const oy = o[1] ?? bh / 2;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // centre of the transformed box = origin + M * (centre - origin); solve for the layout top-left
      const tx = ox - bw / 2;
      const ty = oy - bh / 2;
      bx = cx - ox + (matrix.a * tx + matrix.c * ty);
      by = cy - oy + (matrix.b * tx + matrix.d * ty);
      tf = `translate(${num(X(st, bx) + ox)} ${num(Y(st, by) + oy)}) matrix(${[matrix.a, matrix.b, matrix.c, matrix.d, 0, 0].map(num).join(' ')}) translate(${num(-ox)} ${num(-oy)}) `;
    } else {
      tf = `translate(${num(X(st, bx))} ${num(Y(st, by))}) `;
    }
    const vb = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width > 0 ? svg.viewBox.baseVal : null;
    let inner = '';
    if (vb) {
      const par = svg.preserveAspectRatio.baseVal;
      let sx = bw / vb.width;
      let sy = bh / vb.height;
      let ex = 0;
      let ey = 0;
      if (par.align !== 1) {
        const s = par.meetOrSlice === 2 ? Math.max(sx, sy) : Math.min(sx, sy);
        sx = s;
        sy = s;
        const al = par.align; // 2 xMinYMin .. 10 xMaxYMax
        const xi = [2, 5, 8].includes(al) ? 0 : [3, 6, 9].includes(al) ? 1 : 2;
        const yi = al <= 4 ? 0 : al <= 7 ? 1 : 2;
        ex = ((bw - vb.width * s) * xi) / 2;
        ey = ((bh - vb.height * s) * yi) / 2;
      }
      inner = `translate(${num(ex)} ${num(ey)}) scale(${num(sx)} ${num(sy)}) translate(${num(-vb.x)} ${num(-vb.y)})`;
    }
    const kids = [];
    for (const c of svg.childNodes) {
      if (c.nodeType === 1) svgNode(st, c, kids, rewrite, prefix, idMap);
    }
    if (!kids.length) return;
    // clip to the viewport only when the drawing spills past it
    let clip = '';
    try {
      const bb = svg.getBBox();
      const view = vb ?? { x: 0, y: 0, width: bw, height: bh };
      if (cs.overflowX !== 'visible' && (bb.x < view.x - 0.5 || bb.y < view.y - 0.5 || bb.x + bb.width > view.x + view.width + 0.5 || bb.y + bb.height > view.y + view.height + 0.5)) {
        const id = `clip-${++st.uid}`;
        st.defs.push(`<clipPath id="${id}"><rect x="${num(view.x)}" y="${num(view.y)}" width="${num(view.width)}" height="${num(view.height)}"/></clipPath>`);
        clip = ` clip-path="url(#${id})"`;
      }
    } catch {
      /* not rendered, nothing to measure */
    }
    const opacity = parseFloat(cs.opacity);
    const name = layerNameSvg(st, svg);
    const idAttr = name ? ` id="${attrSafe(name)}"` : '';
    const opAttr = opacity < 0.995 ? ` opacity="${num(opacity)}"` : '';
    const content = clip ? `<g${clip}>${kids.join('')}</g>` : kids.join('');
    // the svg's own background or border, if it has one
    const pre = [];
    const bgc = parseColor(st, cs.backgroundColor);
    if (bgc.a > 0) emitBox(st, svg, cs, rect, name, pre);
    out.push(`${pre.join('')}<g${idAttr}${opAttr} transform="${(tf + inner).trim()}">${content}</g>`);
  }
  function layerNameSvg(st, svg) {
    const comp = svg.getAttribute('data-component');
    if (comp) {
      const v = variantOf(st, svg);
      return v ? `${titleCase(comp)} / ${v}` : titleCase(comp);
    }
    const n = svg.getAttribute('data-name') || svg.getAttribute('data-icon');
    if (n) return `Icon / ${n}`;
    const label = svg.getAttribute('aria-label');
    return label ? `Graphic / ${label.slice(0, 40)}` : 'Graphic';
  }

  function svgAttrs(st, node, rewrite, idMap, prefix) {
    let s = '';
    for (const a of node.attributes) {
      if (DROP_ATTRS.test(a.name)) continue; // paint and font are written from the computed style
      const name = a.name;
      let v = a.value;
      if (name === 'href' || name === 'xlink:href') v = v.startsWith('#') && idMap.has(v.slice(1)) ? `#${idMap.get(v.slice(1))}` : v;
      else v = rewrite(v);
      s += ` ${name === 'href' ? 'xlink:href' : name}="${esc(v)}"`;
    }
    if (node.id) s += ` id="${esc(idMap.get(node.id) ?? prefix + node.id)}"`;
    return s;
  }

  function svgNode(st, node, out, rewrite, prefix, idMap) {
    const tag = node.localName.toLowerCase(); // the HTML parser keeps SVG's camel case (linearGradient, textPath); the names here are lower case
    if (['title', 'desc', 'metadata', 'style', 'script', 'foreignobject'].includes(tag)) return;
    const cs = st.win.getComputedStyle(node);
    if (COPY_RAW.has(tag)) {
      out.push(copyRaw(st, node, rewrite, idMap, prefix));
      return;
    }
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
    if (tag === 'use') {
      const ref = (node.getAttribute('href') || node.getAttribute('xlink:href') || '').replace(/^#/, '');
      const target = ref ? st.doc.getElementById(ref) : null;
      if (!target) return;
      const kids = [];
      const src = target.localName.toLowerCase() === 'symbol' ? Array.from(target.children) : [target];
      for (const c of src) svgNode(st, c, kids, rewrite, prefix, idMap);
      const dx = px(node.getAttribute('x'));
      const dy = px(node.getAttribute('y'));
      const t = [node.getAttribute('transform'), dx || dy ? `translate(${dx} ${dy})` : ''].filter(Boolean).join(' ');
      out.push(`<g${t ? ` transform="${esc(t)}"` : ''}>${kids.join('')}</g>`);
      return;
    }
    const opacity = parseFloat(cs.opacity);
    let attrs = svgAttrs(st, node, rewrite, idMap, prefix);
    if (opacity < 0.995) attrs += ` opacity="${num(opacity)}"`;
    if (GRAPHICS.has(tag)) {
      attrs += computedPaint(st, cs, tag, rewrite);
      if (tag === 'text' || tag === 'tspan' || tag === 'textpath') {
        attrs += ` font-family="${esc(st.opts.fontFamily)}" font-size="${num(px(cs.fontSize))}" font-weight="${weightOf(st, cs)}"`;
        if (cs.fontStyle === 'italic') attrs += ' font-style="italic"';
        if (cs.letterSpacing !== 'normal' && Math.abs(px(cs.letterSpacing)) > 0.001) attrs += ` letter-spacing="${num(px(cs.letterSpacing))}"`;
        if (cs.textAnchor && cs.textAnchor !== 'start') attrs += ` text-anchor="${cs.textAnchor}"`;
        if (cs.dominantBaseline && cs.dominantBaseline !== 'auto') attrs += ` dominant-baseline="${cs.dominantBaseline}"`;
        attrs += featureStyle(cs);
      }
      if (tag === 'image') {
        const href = node.getAttribute('href') || node.getAttribute('xlink:href');
        if (href) attrs = attrs.replace(/ xlink:href="[^"]*"/, '') + ` href="${imageHref(st, node.href && node.href.baseVal ? new URL(node.href.baseVal, st.doc.baseURI).href : href)}"`;
      }
      if (tag === 'text' || tag === 'tspan' || tag === 'textpath') {
        const parts = [];
        for (const c of node.childNodes) {
          if (c.nodeType === 3) parts.push(esc(c.data));
          else if (c.nodeType === 1) svgNode(st, c, parts, rewrite, prefix, idMap);
        }
        out.push(`<${tag === 'textpath' ? 'textPath' : tag}${attrs}>${parts.join('')}</${tag === 'textpath' ? 'textPath' : tag}>`);
      } else {
        out.push(`<${tag}${attrs}/>`);
      }
      return;
    }
    // g, a, switch, nested svg: a group
    const kids = [];
    for (const c of node.childNodes) if (c.nodeType === 1) svgNode(st, c, kids, rewrite, prefix, idMap);
    if (!kids.length) return;
    let groupAttrs = '';
    const tr = node.getAttribute('transform');
    if (tr) groupAttrs += ` transform="${esc(tr)}"`;
    if (opacity < 0.995) groupAttrs += ` opacity="${num(opacity)}"`;
    const cp = node.getAttribute('clip-path');
    if (cp) groupAttrs += ` clip-path="${esc(rewrite(cp))}"`;
    const mk = node.getAttribute('mask');
    if (mk) groupAttrs += ` mask="${esc(rewrite(mk))}"`;
    const gid = node.id ? ` id="${esc(idMap.get(node.id) ?? prefix + node.id)}"` : '';
    out.push(`<g${gid}${groupAttrs}>${kids.join('')}</g>`);
  }
  function computedPaint(st, cs, tag, rewrite) {
    let s = '';
    const fillV = cs.fill;
    if (fillV === 'none') s += ' fill="none"';
    else if (fillV.startsWith('url(')) s += ` fill="${esc(rewrite(fillV).replace(/"/g, ''))}"`;
    else {
      const c = parseColor(st, fillV);
      if (c.a <= 0) return s + ' fill="none"' + computedStroke(st, cs, rewrite);
      s += paintAttrs(c, 'fill', 'fill-opacity');
      const fo = parseFloat(cs.fillOpacity);
      if (fo < 0.995 && c.a >= 0.995) s += ` fill-opacity="${num(fo)}"`;
      else if (fo < 0.995) s = s.replace(/fill-opacity="[^"]*"/, `fill-opacity="${num(c.a * fo)}"`);
    }
    if (cs.fillRule === 'evenodd') s += ' fill-rule="evenodd"';
    if (cs.clipRule === 'evenodd') s += ' clip-rule="evenodd"';
    return s + computedStroke(st, cs, rewrite);
  }
  /** What a stroke's paint (a colour or a gradient) shares: its width, ends, joins and dashes. */
  function strokeShape(cs) {
    let s = ` stroke-width="${num(px(cs.strokeWidth))}"`;
    if (cs.strokeLinecap !== 'butt') s += ` stroke-linecap="${cs.strokeLinecap}"`;
    if (cs.strokeLinejoin !== 'miter') s += ` stroke-linejoin="${cs.strokeLinejoin}"`;
    if (cs.strokeDasharray && cs.strokeDasharray !== 'none') s += ` stroke-dasharray="${esc(cs.strokeDasharray.replace(/px/g, '').replace(/,\s*/g, ' '))}"`;
    if (px(cs.strokeDashoffset)) s += ` stroke-dashoffset="${num(px(cs.strokeDashoffset))}"`;
    return s;
  }
  function computedStroke(st, cs, rewrite) {
    let s = '';
    const strokeV = cs.stroke;
    if (strokeV !== 'none') {
      if (strokeV.startsWith('url(')) {
        s += ` stroke="${esc(rewrite(strokeV).replace(/"/g, ''))}"`;
        s += strokeShape(cs);
      } else {
        const c = parseColor(st, strokeV);
        if (c.a > 0) {
          s += paintAttrs(c, 'stroke', 'stroke-opacity');
          const so = parseFloat(cs.strokeOpacity);
          if (so < 0.995) s = s.replace(/stroke-opacity="[^"]*"/, '') + ` stroke-opacity="${num(c.a * so)}"`;
          s += strokeShape(cs);
        }
      }
    }
    return s;
  }
  function copyRaw(st, node, rewrite, idMap, prefix) {
    const tag = node.localName.toLowerCase(); // the HTML parser keeps SVG's camel case (linearGradient), the sets here are lower case
    const name = tag === 'lineargradient' ? 'linearGradient' : tag === 'radialgradient' ? 'radialGradient' : tag === 'clippath' ? 'clipPath' : tag;
    let attrs = '';
    for (const a of node.attributes) {
      if (/^(class|style|id|data-.*|aria-.*)$/.test(a.name)) continue;
      let v = a.value;
      if (a.name === 'href' || a.name === 'xlink:href') v = v.startsWith('#') && idMap.has(v.slice(1)) ? `#${idMap.get(v.slice(1))}` : v;
      else v = rewrite(v);
      attrs += ` ${a.name === 'href' ? 'xlink:href' : a.name}="${esc(v)}"`;
    }
    if (node.id) attrs += ` id="${esc(idMap.get(node.id) ?? prefix + node.id)}"`;
    if (tag === 'stop') {
      const cs = st.win.getComputedStyle(node);
      const c = parseColor(st, cs.stopColor);
      attrs = attrs.replace(/ stop-color="[^"]*"/, '').replace(/ stop-opacity="[^"]*"/, '') + ` stop-color="${hex(c)}" stop-opacity="${num(c.a * parseFloat(cs.stopOpacity))}"`;
      return `<stop${attrs}/>`;
    }
    const inner = [];
    for (const c of node.childNodes) {
      if (c.nodeType !== 1) continue;
      if (COPY_RAW.has(c.localName.toLowerCase())) inner.push(copyRaw(st, c, rewrite, idMap, prefix));
      else svgNode(st, c, inner, rewrite, prefix, idMap);
    }
    return `<${name}${attrs}>${inner.join('')}</${name}>`;
  }

  /**
   * The `data-component` elements on screen, with their component, variant and position in `document.querySelectorAll('[data-component]')`:
   * the driver's inventory. Hidden, staging-only and off-screen ones are left out.
   */
  function inventory(doc, options) {
    const opts = { ...DEFAULTS, ...(options ?? {}) };
    const win = doc.defaultView;
    const st = createState(doc, win, opts);
    const found = [];
    const all = Array.from(doc.querySelectorAll('[data-component]'));
    all.forEach((el, domIndex) => {
      if (el.closest('[data-staging-only]')) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= win.innerWidth || r.top >= win.innerHeight) return;
      for (let p = el; p; p = p.parentElement) {
        const pcs = win.getComputedStyle(p);
        if (pcs.display === 'none' || pcs.visibility === 'hidden' || parseFloat(pcs.opacity) === 0) return;
      }
      found.push({ component: el.getAttribute('data-component'), variant: variantOf(st, el), domIndex });
    });
    return found;
  }

  root.pmsUiExport = { serialize, inventory, DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
