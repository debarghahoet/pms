#!/usr/bin/env python3
"""Build tokens.css from DESIGN.md and check the design system's rules.

Usage:
    python3 -I build_tokens.py DESIGN.md <outdir> [--tables-dir DIR]

    <outdir>        where tokens.css is written (normally this folder, the pack's design/ folder)
    --tables-dir    if given, tables.md (markdown tables of every token) is written there

Standard library only, one file (python3 -I drops the script's folder from sys.path).
DESIGN.md's YAML front matter is the single source of truth. This script:
  1. parses a small YAML subset (nested maps; quoted and unquoted scalars; comments);
  2. resolves {group.token} and {group.token.field} references, failing on any that
     does not resolve, points at a map, or is circular;
  3. writes tokens.css (generated; never edit it by hand);
  4. runs the checks below and exits non-zero if any fails:
       (a) contrast: text pairs >= 4.5:1, non-text pairs >= 3:1, exemptions listed
       (b) nesting: concentric radii land on radius tokens (incl. outer 10, inset 4 -> 6)
       (c) control heights: line-height + 2 x padding-block + borders = size, in the
           base and touch contexts of the emitted CSS
       (d) grid: line-heights, spaces, sizes and layout values on the 4 px grid
           (2 px half-steps where 11 §4 allows them)
       (e) components reference existing tokens only (no raw hex or px)
       (f) spacing ladder: inside a group < between groups < container padding
       (g) baseline conformance (the fixed scales in 11), derivations, primitive use, "#106CF7 is never text"
"""
import math
import re
import sys

# --------------------------------------------------------------------------- errors
FAILURES = []
OUT = []


def say(line=""):
    OUT.append(line)
    print(line)


def fail(check, msg):
    FAILURES.append(f"[{check}] {msg}")
    say(f"  FAIL [{check}] {msg}")


class ParseError(Exception):
    pass


# --------------------------------------------------------------------------- YAML subset
KEY_RE = re.compile(r"""^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s:#'"][^:#]*?))\s*:(?:\s+|$)(.*)$""")


def _parse_double(s, lineno):
    out, i = [], 1
    while i < len(s):
        c = s[i]
        if c == "\\":
            if i + 1 >= len(s):
                raise ParseError(f"line {lineno}: bad escape")
            n = s[i + 1]
            out.append({"n": "\n", "t": "\t", '"': '"', "\\": "\\"}.get(n, None) or _bad(lineno, n))
            i += 2
            continue
        if c == '"':
            return "".join(out), s[i + 1:]
        out.append(c)
        i += 1
    raise ParseError(f"line {lineno}: unterminated double-quoted string")


def _bad(lineno, ch):
    raise ParseError(f"line {lineno}: unsupported escape \\{ch}")


def _parse_single(s, lineno):
    out, i = [], 1
    while i < len(s):
        c = s[i]
        if c == "'":
            if i + 1 < len(s) and s[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            return "".join(out), s[i + 1:]
        out.append(c)
        i += 1
    raise ParseError(f"line {lineno}: unterminated single-quoted string")


def _scalar(rest, lineno):
    """Return (value, comment). value None means 'a nested map follows'."""
    rest = rest.strip()
    if rest == "" or rest.startswith("#"):
        return None, rest[1:].strip() if rest.startswith("#") else ""
    if rest[0] in "\"'":
        val, tail = (_parse_double if rest[0] == '"' else _parse_single)(rest, lineno)
        tail = tail.strip()
        if tail and not tail.startswith("#"):
            raise ParseError(f"line {lineno}: text after a quoted value: {tail!r}")
        return val, tail[1:].strip() if tail else ""
    if rest[0] in "[{&*!|>-" and not re.match(r"^-?\d", rest):
        raise ParseError(f"line {lineno}: unsupported YAML syntax {rest[:12]!r} (flow, anchors, blocks and lists are not in the subset)")
    m = re.search(r"\s#", rest)
    comment = ""
    if m:
        comment = rest[m.end():].strip()
        rest = rest[:m.start()].rstrip()
    return rest, comment


def parse_yaml_subset(text, first_line=1):
    root = {}
    comments = {}
    stack = [(-1, root, ())]
    pending = None  # (indent, path) of a key that needs a nested map
    for offset, raw in enumerate(text.split("\n")):
        lineno = first_line + offset
        if raw.strip() == "" or raw.lstrip().startswith("#"):
            continue
        if "\t" in raw[: len(raw) - len(raw.lstrip())]:
            raise ParseError(f"line {lineno}: tab in indentation")
        indent = len(raw) - len(raw.lstrip(" "))
        line = raw.strip()
        if line.startswith("- "):
            raise ParseError(f"line {lineno}: lists are not in the YAML subset")
        if pending is not None:
            if indent <= pending[0]:
                raise ParseError(f"line {lineno - 1}: key '{'.'.join(pending[1])}' has no value")
            pending = None
        while indent <= stack[-1][0]:
            stack.pop()
        parent_indent, parent, ppath = stack[-1]
        m = KEY_RE.match(line)
        if not m:
            raise ParseError(f"line {lineno}: expected 'key: value', got {line!r}")
        key = m.group(1) if m.group(1) is not None else (m.group(2).replace("''", "'") if m.group(2) is not None else m.group(3).strip())
        if key in parent:
            raise ParseError(f"line {lineno}: duplicate key '{'.'.join(ppath + (key,))}'")
        value, comment = _scalar(m.group(4), lineno)
        path = ppath + (key,)
        if comment:
            comments[path] = comment
        if value is None:
            child = {}
            parent[key] = child
            stack.append((indent, child, path))
            pending = (indent, path)
        else:
            parent[key] = value
    if pending is not None:
        raise ParseError(f"key '{'.'.join(pending[1])}' has no value at end of front matter")
    return root, comments


def read_front_matter(path):
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    if not lines or lines[0].strip() != "---":
        raise ParseError("DESIGN.md must start with a '---' front-matter line")
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            return "\n".join(lines[1:i]), 2
    raise ParseError("front matter has no closing '---'")


# --------------------------------------------------------------------------- references
REF_RE = re.compile(r"\{([A-Za-z0-9_\-]+(?:\.[A-Za-z0-9_\-]+)+)\}")


class Tokens:
    def __init__(self, tree):
        self.tree = tree
        self.cache = {}

    def lookup(self, path):
        node = self.tree
        for part in path.split("."):
            if not isinstance(node, dict) or part not in node:
                raise KeyError(path)
            node = node[part]
        return node

    def resolve(self, value, stack=()):
        if not isinstance(value, str):
            raise TypeError("cannot resolve a map")

        def repl(m):
            ref = m.group(1)
            if ref in stack:
                raise ValueError("circular reference: " + " -> ".join(stack + (ref,)))
            try:
                target = self.lookup(ref)
            except KeyError:
                raise ValueError(f"unresolved reference {{{ref}}}")
            if isinstance(target, dict):
                # A whole text style may be referenced, as in the base format's
                # components (typography: "{typography.label}"). Any other map is an error.
                parts = ref.split(".")
                if len(parts) == 2 and parts[0] == "typography":
                    return f"text-style:{parts[1]}"
                raise ValueError(f"reference {{{ref}}} points at a map, not a value")
            if ref not in self.cache:
                self.cache[ref] = self.resolve(target, stack + (ref,))
            return self.cache[ref]

        return REF_RE.sub(repl, value)

    def get(self, path):
        return self.resolve(self.lookup(path), (path,))


def full_ref(value):
    m = REF_RE.fullmatch(value.strip()) if isinstance(value, str) else None
    return m.group(1) if m else None


def walk(tree, prefix=()):
    for k, v in tree.items():
        if isinstance(v, dict):
            yield from walk(v, prefix + (k,))
        else:
            yield prefix + (k,), v


# --------------------------------------------------------------------------- units and colour
def px(value):
    v = value.strip()
    if v in ("0", "0px"):
        return 0.0
    m = re.fullmatch(r"(-?\d+(?:\.\d+)?)px", v)
    if not m:
        raise ValueError(f"not a px length: {value!r}")
    return float(m.group(1))


def fmt_px(x):
    if x >= 9999:
        return "full"
    return (f"{x:.2f}".rstrip("0").rstrip(".")) if x != int(x) else str(int(x))


def parse_colour(value):
    v = value.strip()
    m = re.fullmatch(r"#([0-9A-Fa-f]{6})", v)
    if m:
        h = m.group(1)
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (1.0,)
    m = re.fullmatch(r"rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)", v)
    if m:
        return (int(m.group(1)), int(m.group(2)), int(m.group(3)), float(m.group(4)))
    raise ValueError(f"not a colour: {value!r}")


def composite(fg, bg):
    a = fg[3]
    if bg[3] != 1.0:
        raise ValueError("background must be opaque after compositing")
    return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3)) + (1.0,)


def hexof(c):
    return "#" + "".join("%02X" % int(math.floor(x + 0.5)) for x in c[:3])


def luminance(c):
    def lin(x):
        x = x / 255.0
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(x) for x in c[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def trunc2(x):
    return f"{math.floor(x * 100) / 100:.2f}"


def mix(a, pct, b):
    return tuple(math.floor(b[i] + (a[i] - b[i]) * pct + 0.5) for i in range(3)) + (1.0,)


# --------------------------------------------------------------------------- CSS names
PRIMITIVE_RE = re.compile(r"^(blue|gray|green|amber|red|mint|sky|purple)-\d+$")
TYPE_FIELDS = {"fontSize": "", "lineHeight": "-lh", "fontWeight": "-weight",
               "letterSpacing": "-tracking", "fontFamily": "-family", "fontVariantNumeric": "-numeric"}


def css_name(path):
    g = path[0]
    k = path[1] if len(path) > 1 else None
    if g == "colors" and len(path) == 2:
        return f"--{k}" if PRIMITIVE_RE.match(k) else f"--color-{k}"
    if g == "font" and len(path) == 2:
        return f"--font-{k}"
    if g == "typography" and len(path) == 3 and path[2] in TYPE_FIELDS:
        return f"--text-{k}{TYPE_FIELDS[path[2]]}"
    simple = {"rounded": "--radius-", "spacing": "--space-", "sizes": "--size-", "icons": "--size-icon-",
              "elevation": "--", "z": "--z-", "motion": "--motion-", "layout": "--layout-",
              "breakpoints": "--breakpoint-"}
    if g in simple and len(path) == 2:
        return simple[g] + k
    if g == "shape" and path == ("shape", "corner"):
        return "--corner-shape"
    if g == "controls" and len(path) == 3 and path[2] == "paddingBlock":
        return f"--size-{k}-padding-block"
    return None


SECTION_ORDER = [
    ("Primitives: colour", lambda p: p[0] == "colors" and PRIMITIVE_RE.match(p[1])),
    ("Semantic: colour", lambda p: p[0] == "colors" and not PRIMITIVE_RE.match(p[1])),
    ("Semantic: font", lambda p: p[0] == "font"),
    ("Semantic: text (scale, then roles)", lambda p: p[0] == "typography"),
    ("Semantic: space", lambda p: p[0] == "spacing"),
    ("Semantic: radius", lambda p: p[0] == "rounded"),
    ("Semantic: corner shape", lambda p: p[0] == "shape"),
    ("Semantic: size", lambda p: p[0] in ("sizes", "icons")),
    ("Semantic: size (declared control padding; checked by (c))", lambda p: p[0] == "controls"),
    ("Semantic: shadow", lambda p: p[0] == "elevation"),
    ("Semantic: z-index", lambda p: p[0] == "z"),
    ("Semantic: motion", lambda p: p[0] == "motion"),
    ("Semantic: layout", lambda p: p[0] == "layout"),
    ("Semantic: breakpoints (for reference and JS; media queries must use the literal values)", lambda p: p[0] == "breakpoints"),
]


# --------------------------------------------------------------------------- main
def main(argv):
    args = argv[1:]
    tables_dir = None
    if "--tables-dir" in args:
        i = args.index("--tables-dir")
        if i + 1 >= len(args):
            print("--tables-dir needs a folder", file=sys.stderr)
            return 2
        tables_dir = args[i + 1]
        del args[i:i + 2]
    if len(args) != 2:
        print(__doc__.split("\n\n")[1], file=sys.stderr)
        return 2
    design_path, outdir = args

    try:
        fm, first = read_front_matter(design_path)
        tree, comments = parse_yaml_subset(fm, first)
    except ParseError as e:
        print(f"PARSE ERROR: {e}", file=sys.stderr)
        return 1
    T = Tokens(tree)

    say("build_tokens.py: checks for " + design_path.split("/")[-1])
    say("=" * 78)

    # ---- resolve every scalar once, so a bad reference anywhere fails loudly
    say("\nReferences")
    resolved = {}
    for path, raw in walk(tree):
        try:
            resolved[path] = T.resolve(raw, (".".join(path),))
        except ValueError as e:
            fail("refs", f"{'.'.join(path)}: {e}")
    if FAILURES:
        return finish(1)
    n_refs = sum(len(REF_RE.findall(v)) for _, v in walk(tree))
    say(f"  ok: {n_refs} references resolved, none circular or dangling")

    # ---- CSS variable map
    emit = []  # (section, name, value, path)
    css_of_path = {}
    cssvals = {}
    for path, raw in walk(tree):
        name = css_name(path)
        if not name:
            continue
        if name in cssvals:
            fail("names", f"duplicate custom property {name}")
        ref = full_ref(raw)
        refpath = tuple(ref.split(".")) if ref else None
        css_of_path[path] = name
        cssvals[name] = resolved[path]
        emit.append((path, name, raw, refpath))

    def css_value(raw, refpath, resolved_value):
        if refpath and css_name(refpath):
            return f"var({css_name(refpath)})"
        return resolved_value

    # ---- media contexts
    bp = {k: px(T.get(f"breakpoints.{k}")) for k in tree.get("breakpoints", {})}
    media_queries = {
        "tablet": f"@media (max-width: {bp['lg'] - 0.02:.2f}px)",
        "touch": f"@media (max-width: {bp['sm'] - 0.02:.2f}px)",
        "print": "@media print",
        "reduced-motion": "@media (prefers-reduced-motion: reduce)",
    }
    media = {}
    for ctx, overrides in tree.get("media", {}).items():
        if ctx not in media_queries:
            fail("media", f"unknown media context '{ctx}'")
            continue
        media[ctx] = []
        for key, raw in overrides.items():
            name = "--" + key
            if name not in cssvals:
                fail("media", f"{ctx}: overrides {name}, which is not a base token")
                continue
            ref = full_ref(raw)
            refpath = tuple(ref.split(".")) if ref else None
            media[ctx].append((name, css_value(raw, refpath, resolved[("media", ctx, key)]), resolved[("media", ctx, key)]))

    # ---- write tokens.css
    css = []
    css.append("/*")
    css.append(" * tokens.css: GENERATED by build_tokens.py from DESIGN.md. Do not edit by hand.")
    css.append(" * Change DESIGN.md's front matter, then run:")
    css.append(" *   python3 -I build_tokens.py DESIGN.md . --tables-dir <work folder>")
    css.append(" * Component CSS uses the semantic tokens only (never primitives, raw hex or px;")
    css.append(" * 0 and 1px hairlines excepted).")
    css.append(" */")
    css.append("")
    css.append(":root {")
    for title, pred in SECTION_ORDER:
        rows = [e for e in emit if pred(e[0])]
        if not rows:
            continue
        css.append(f"  /* {title} */")
        for path, name, raw, refpath in rows:
            css.append(f"  {name}: {css_value(raw, refpath, resolved[path])};")
        css.append("")
    if css[-1] == "":
        css.pop()
    css.append("}")
    for ctx in ("tablet", "touch", "print", "reduced-motion"):
        if ctx not in media:
            continue
        css.append("")
        label = {"tablet": "below 1024 px", "touch": "below 600 px: touch sizes (09 §10.5)",
                 "print": "print (09 §10.5, D65)", "reduced-motion": "reduced motion: no motion"}[ctx]
        css.append(f"/* {label} */")
        css.append(f"{media_queries[ctx]} {{")
        css.append("  :root {")
        for name, value, _ in media[ctx]:
            css.append(f"    {name}: {value};")
        css.append("  }")
        css.append("}")
    css.append("")
    switch = tree.get("shape", {}).get("squircle-when-supported", "off")
    if switch not in ("on", "off"):
        fail("g", "shape.squircle-when-supported must be \"on\" or \"off\"")
    block = ["@supports (corner-shape: squircle) {", "  :root {", "    --corner-shape: squircle;", "  }", "}"]
    css.append("/* The squircle switch (D93). The radius maths is the same for both shapes.")
    css.append("   It is " + ("ON." if switch == "on" else "off in v1, because NFR-20 still includes browsers without corner-shape."))
    css.append("   To switch, set shape.squircle-when-supported to \"on\" in DESIGN.md and rebuild. */")
    if switch == "on":
        css.extend(block)
    else:
        css.append("/*")
        css.extend(block)
        css.append("*/")
    css_text = "\n".join(css) + "\n"
    out_path = outdir.rstrip("/") + "/tokens.css"
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(css_text)
    say(f"  wrote {out_path}: {len(emit)} custom properties, {sum(len(v) for v in media.values())} media overrides")

    tables = []  # markdown for tables.md

    # ================================================================ (a) contrast
    say("\n(a) Contrast (WCAG 2.2 relative luminance; ratios truncated, never rounded up)")
    # self-test against the measured baseline table (11 §2.1)
    baseline_table = {
        "#106CF7": [4.66, 4.46, 4.37, 4.08, 3.77, 4.66],
        "#0B5BD6": [6.03, 5.78, 5.67, 5.29, 4.88, 6.03],
        "#0B5092": [8.15, 7.81, 7.66, 7.14, 6.60, 8.15],
    }
    bgs = ["#FFFFFF", "#FAFAFA", "#F6F8FA", "#E8F1FB", "#DEE8F8"]
    st_ok = True
    st_rows = []
    for fg, expected in baseline_table.items():
        got = [contrast(parse_colour(fg), parse_colour(b)) for b in bgs] + [contrast(parse_colour("#FFFFFF"), parse_colour(fg))]
        st_rows.append((fg, got))
        for g_, e_ in zip(got, expected):
            if abs(round(g_, 2) - e_) > 0.0051:
                st_ok = False
                fail("a", f"self-test: {fg} gives {g_:.4f}, the baseline says {e_}")
    say("  self-test: the measured baseline table is reproduced" if st_ok else "  self-test FAILED")
    tables.append("## Contrast self-test (reproduces the measured baseline table)\n")
    tables.append("| Colour | On #FFFFFF | On #FAFAFA | On #F6F8FA | On #E8F1FB | On #DEE8F8 | White text on it |")
    tables.append("|---|---|---|---|---|---|---|")
    for fg, got in st_rows:
        tables.append(f"| {fg} | " + " | ".join(f"{g_:.3f}" for g_ in got) + " |")
    tables.append("")

    PAIR_RE = re.compile(r"^(exempt\s+)?(\{[^}]+\})\s+on\s+(\{[^}]+\})(?:\s+over\s+(\{[^}]+\}))?(?:\s+min\s+([\d.]+))?\s*(?::\s*(.*))?$")
    rows = []
    for key, raw in tree.get("contrast_pairs", {}).items():
        m = PAIR_RE.match(raw)
        if not m:
            fail("a", f"contrast_pairs.{key}: cannot read {raw!r}")
            continue
        exempt, fgr, bgr, baser, minv, reason = m.groups()
        if exempt and not reason:
            fail("a", f"contrast_pairs.{key}: an exemption needs a reason")
        if not exempt and not minv:
            fail("a", f"contrast_pairs.{key}: no minimum")
            continue
        try:
            fg = parse_colour(T.resolve(fgr))
            bg = parse_colour(T.resolve(bgr))
            if bg[3] < 1.0:
                if not baser:
                    raise ValueError("translucent background needs 'over'")
                bg = composite(bg, parse_colour(T.resolve(baser)))
            if fg[3] < 1.0:
                fg = composite(fg, bg)
        except ValueError as e:
            fail("a", f"contrast_pairs.{key}: {e}")
            continue
        r = contrast(fg, bg)
        kind = "exempt" if exempt else ("text" if float(minv) >= 4.5 else "non-text")
        ok = bool(exempt) or r >= float(minv)
        status = "EXEMPT" if exempt else ("PASS" if ok else "FAIL")
        rows.append((key, fgr.strip("{}"), hexof(fg), bgr.strip("{}") + (f" over {baser.strip('{}')}" if baser else ""), hexof(bg), r, minv or "-", kind, status, reason or ""))
        if not ok:
            fail("a", f"{key}: {trunc2(r)} < {minv}")
    say(f"  {'pair':<26} {'fg':<8} {'bg':<8} {'ratio':>6}  min  result")
    for key, fgn, fgh, bgn, bgh, r, minv, kind, status, reason in rows:
        say(f"  {key:<26} {fgh:<8} {bgh:<8} {trunc2(r):>6}  {minv:<4} {status}")
    n_text = sum(1 for r_ in rows if r_[7] == "text")
    n_non = sum(1 for r_ in rows if r_[7] == "non-text")
    n_ex = sum(1 for r_ in rows if r_[7] == "exempt")
    low_text = min((r_[5] for r_ in rows if r_[7] == "text"), default=0)
    low_non = min((r_[5] for r_ in rows if r_[7] == "non-text"), default=0)
    say(f"  summary: {n_text} text pairs (lowest {trunc2(low_text)}), {n_non} non-text pairs (lowest {trunc2(low_non)}), {n_ex} exempt")
    for key, fgn, fgh, bgn, bgh, r, minv, kind, status, reason in rows:
        if status == "EXEMPT":
            say(f"  exempt {key}: {reason}")
    tables.append("## Contrast pairs (measured by build_tokens.py)\n")
    tables.append("Ratios are WCAG 2.2 contrast ratios, truncated to two decimals. Translucent colours are composited first.\n")
    tables.append("| Pair | Foreground | Background | Ratio | Min | Kind | Result |")
    tables.append("|---|---|---|---|---|---|---|")
    for key, fgn, fgh, bgn, bgh, r, minv, kind, status, reason in rows:
        res = status if status != "EXEMPT" else f"exempt: {reason}"
        tables.append(f"| {key} | `{fgn}` {fgh} | `{bgn}` {bgh} | {trunc2(r)} | {minv} | {kind} | {res} |")
    tables.append("")

    # "#106CF7 is never text" and the fixed brand colours
    colours = tree["colors"]
    for k in colours:
        if (k.startswith("text") or k.endswith("-text")) and T.get(f"colors.{k}").upper() == "#4F46E5":
            fail("g", f"colors.{k} is #4F46E5, which is never a text colour")
    fixed = {"accent": "#4F46E5", "focus-ring": "#4F46E5", "on-accent": "#FFFFFF", "text": "#101828", "bg-canvas": "#FFFFFF"}
    for k, v in fixed.items():
        if T.get(f"colors.{k}").upper() != v:
            fail("g", f"colors.{k} must be {v} (11 §2)")

    # ================================================================ (b) nesting
    say("\n(b) Nesting (r_inner = r_outer - inset, floor 2 px; rings: r + offset)")
    radius_scale = {}
    for k, v in tree["rounded"].items():
        if full_ref(v) is None:
            radius_scale[px(v)] = k
    border_w = px(T.get("sizes.border"))
    say(f"  {'pair':<24} {'mode':<10} {'r_outer':>7} {'inset':>6} {'result':>7}  token")
    tables.append("## Nesting (concentric radii)\n")
    tables.append("| Pair | Mode | Container radius | Inset | Result | Lands on |")
    tables.append("|---|---|---|---|---|---|")
    user_example = False
    for key, e in tree.get("nesting", {}).items():
        R = px(T.resolve(e["container"]))
        ins = px(T.resolve(e["inset"]))
        mode = e["mode"]
        exp = e.get("expect", "none")
        exp_px = px(T.resolve(exp)) if exp != "none" else None
        full = R >= 9999
        if mode == "concentric":
            if ins >= R:
                fail("b", f"{key}: inset {fmt_px(ins)} >= r_outer {fmt_px(R)}, so the child keeps its own radius (use mode own)")
                continue
            res = R if full else max(2.0, R - ins)
        elif mode == "own":
            if ins < R:
                fail("b", f"{key}: inset {fmt_px(ins)} < r_outer {fmt_px(R)}, so the concentric rule applies")
                continue
            res = exp_px
        elif mode == "clip":
            if ins != border_w:
                fail("b", f"{key}: clip is only for flush children (inset = border width {fmt_px(border_w)})")
                continue
            res = None
        elif mode == "ring-out":
            res = R if full else R + ins
        elif mode == "ring-in":
            res = R if full else max(0.0, R - ins)
        else:
            fail("b", f"{key}: unknown mode {mode}")
            continue
        if mode != "clip":
            if res not in radius_scale:
                fail("b", f"{key}: {fmt_px(res)} px is not a radius token")
            elif exp_px != res:
                fail("b", f"{key}: gives {fmt_px(res)}, expected {fmt_px(exp_px)}")
        token = "none: the container clips (overflow), so the browser's inner radius r - border applies" if mode == "clip" else f"--radius-{radius_scale.get(res, '?')}"
        if mode == "own":
            token = f"own radius {exp.strip('{}')} (inset >= r_outer)"
        if R == 12 and ins == 4 and res == 8 and mode == "concentric":
            user_example = True
        say(f"  {key:<24} {mode:<10} {fmt_px(R):>7} {fmt_px(ins):>6} {fmt_px(res) if res is not None else '-':>7}  {token}")
        tables.append(f"| {key} | {mode} | {fmt_px(R)} | {fmt_px(ins)} | {fmt_px(res) if res is not None else '-'} | {token} |")
    tables.append("")
    if user_example:
        say("  ok: the user's example (outer 12, inset 4 -> 8) is in the table and lands on --radius-8")
    else:
        fail("b", "the user's example (outer 12, inset 4 -> 8) is missing")

    # ================================================================ (c) control heights
    say("\n(c) Control heights: content (line-height, chip or control) + 2 x padding-block + borders x border = size")
    tables.append("## Control heights\n")
    tables.append("| Box | Content | Padding-block (token) | Borders | Height | Equation |")
    tables.append("|---|---|---|---|---|---|")
    target_min = px(T.get("sizes.target-min"))
    for key, c in tree.get("controls", {}).items():
        h = px(T.resolve(c["height"]))
        lh = px(T.resolve(c["content"]))
        pb = px(T.resolve(c["paddingBlock"]))
        bw = px(T.resolve(c["border"]))
        nb = int(c.get("borders", "2"))
        total = lh + 2 * pb + nb * bw
        eq = f"{fmt_px(lh)} + 2 x {fmt_px(pb)} + {nb} x {fmt_px(bw)} = {fmt_px(total)}"
        ok = abs(total - h) < 1e-9
        say(f"  {key:<14} {eq:<28} {'=' if ok else '!='} {fmt_px(h)}  {'PASS' if ok else 'FAIL'}")
        tables.append(f"| {key} | {fmt_px(lh)} | {fmt_px(pb)} (`--size-{key}-padding-block`) | {nb} x {fmt_px(bw)} | {fmt_px(h)} | {eq} |")
        if not ok:
            fail("c", f"{key}: {eq}, but the size is {fmt_px(h)}")
        if h < target_min:
            fail("c", f"{key}: {fmt_px(h)} is below the 24 px target minimum")
    tables.append("")

    # the emitted CSS in base and touch contexts
    def ctx_vals(ctx):
        vals = dict(cssvals)
        for name, _, res in media.get(ctx, []):
            vals[name] = res
        return vals
    for ctx in ("base", "touch"):
        vals = ctx_vals(ctx) if ctx != "base" else dict(cssvals)
        for s in ("sm", "md", "lg"):
            h = px(vals[f"--size-control-{s}"])
            lh = px(vals["--text-control-lh"])
            pb = px(vals[f"--size-control-{s}-padding-block"])
            bw = px(vals["--size-border"])
            total = lh + 2 * pb + 2 * bw
            ok = abs(total - h) < 1e-9
            say(f"  css {ctx:<5} --size-control-{s}: {fmt_px(lh)} + 2 x {fmt_px(pb)} + 2 x {fmt_px(bw)} = {fmt_px(total)} vs {fmt_px(h)}  {'PASS' if ok else 'FAIL'}")
            if not ok:
                fail("c", f"emitted CSS ({ctx}): --size-control-{s} does not add up")
            if ctx == "touch" and h < px(vals["--size-control-touch"]):
                fail("c", f"touch: --size-control-{s} is below --size-control-touch")
            flh = px(vals["--text-field-lh"])
            fpb = px(vals[f"--size-field-{s}-padding-block"])
            ftotal = flh + 2 * fpb + 2 * bw
            fok = abs(ftotal - h) < 1e-9
            say(f"  css {ctx:<5} --size-field-{s}: {fmt_px(flh)} + 2 x {fmt_px(fpb)} + 2 x {fmt_px(bw)} = {fmt_px(ftotal)} vs {fmt_px(h)}  {'PASS' if fok else 'FAIL'}")
            if not fok:
                fail("c", f"emitted CSS ({ctx}): --size-field-{s} does not add up")
        if "--size-header-padding-block" in vals:
            h = px(vals["--layout-header-height"])
            inner = px(vals["--size-control-md"])
            pb = px(vals["--size-header-padding-block"])
            ok = abs(inner + 2 * pb - h) < 1e-9
            say(f"  css {ctx:<5} --layout-header-height: control {fmt_px(inner)} + 2 x {fmt_px(pb)} = {fmt_px(inner + 2 * pb)} vs {fmt_px(h)}  {'PASS' if ok else 'FAIL'}")
            if not ok:
                fail("c", f"emitted CSS ({ctx}): the header does not add up")

    # ================================================================ (d) grid
    say("\n(d) Grid: multiples of 4 px; 2 px half-steps where 11 §4 allows them")
    grid_rows = 0

    def on_grid(where, value, half_ok=False, exempt=None):
        nonlocal grid_rows
        grid_rows += 1
        x = px(value)
        if exempt:
            return
        if x % 4 == 0 or (half_ok and x % 2 == 0):
            return
        fail("d", f"{where} = {fmt_px(x)} px is off the grid")

    for k, v in tree["spacing"].items():
        on_grid(f"spacing.{k}", T.resolve(v), half_ok=k.endswith("-5"))
    for k, e in tree["typography"].items():
        on_grid(f"typography.{k}.lineHeight", T.resolve(e["lineHeight"]))
    exempt_sizes = {"border": "the 1 px hairline (the one exception, 11 §4)", "accent-bar": "the 3 px marker bar of the current item (the second exception, 11 §4)"}
    half_sizes = {"focus-ring", "focus-ring-offset"}
    for k, v in tree["sizes"].items():
        on_grid(f"sizes.{k}", v, half_ok=k in half_sizes, exempt=exempt_sizes.get(k))
    for k, v in tree["layout"].items():
        on_grid(f"layout.{k}", v)
    for k, v in tree["breakpoints"].items():
        on_grid(f"breakpoints.{k}", v)
    say(f"  checked {grid_rows} values; exempt: sizes.border (1 px hairline); half-steps allowed: spacing 0-5 and 1-5, focus ring 2 px")
    say("  not checked by design: controls.*.paddingBlock (declared, then proven by (c)); icon strokes; font sizes")

    # ================================================================ (e) components
    say("\n(e) Components reference existing tokens only")
    allowed_words = {"calc", "transparent", "none", "solid", "-", "+", "(", ")"}
    n_comp_refs = 0
    for comp, props in tree.get("components", {}).items():
        for prop, raw in props.items():
            refs = REF_RE.findall(raw)
            n_comp_refs += len(refs)
            for r in refs:
                if r.split(".")[0] in ("components", "contrast_pairs", "nesting", "ladder", "media", "derivations"):
                    fail("e", f"components.{comp}.{prop}: references {r}, which is not a token")
            rest = REF_RE.sub(" ", raw).replace("(", " ( ").replace(")", " ) ")
            for word in rest.split():
                if word not in allowed_words:
                    fail("e", f"components.{comp}.{prop}: raw value {word!r}; use a token")
    say(f"  ok: {len(tree.get('components', {}))} components, {n_comp_refs} references, no raw values" if not any(f.startswith('[e]') for f in FAILURES) else "  failures above")

    # ================================================================ (f) ladder
    say("\n(f) Spacing ladder: inside a group < between groups < container padding")
    tables.append("## Spacing ladder\n")
    tables.append("| Container | Steps (px) | Result |")
    tables.append("|---|---|---|")
    for key, raw in tree.get("ladder", {}).items():
        steps = [px(T.resolve(p.strip())) for p in raw.split("<")]
        ok = all(a < b for a, b in zip(steps, steps[1:]))
        say(f"  {key:<12} {' < '.join(fmt_px(s) for s in steps):<22} {'PASS' if ok else 'FAIL'}")
        tables.append(f"| {key} | {' < '.join(fmt_px(s) for s in steps)} | {'PASS' if ok else 'FAIL'} |")
        if not ok:
            fail("f", f"ladder.{key} is not strictly increasing")
    tables.append("")

    # ================================================================ (g) baseline, derivations, primitives
    say("\n(g) Baseline conformance, derivations and primitive use")
    baseline = {
        "spacing": {"0": 0, "0-5": 2, "1": 4, "1-5": 6, "2": 8, "3": 12, "4": 16, "5": 20, "6": 24, "8": 32, "10": 40, "12": 48, "16": 64},
        # 28: the closed sidebar's pill, by the owner's rule of 13 Dec (ui-standards 3.7d: its 40 round buttons' 20 + 8 of padding)
        "rounded": {"0": 0, "2": 2, "4": 4, "6": 6, "8": 8, "10": 10, "12": 12, "14": 14, "16": 16, "20": 20, "28": 28, "full": 9999},
    }
    for g, exp in baseline.items():
        got = {k: px(v) for k, v in tree[g].items() if full_ref(v) is None}
        if got != {k: float(v) for k, v in exp.items()}:
            fail("g", f"{g} scale differs from the baseline in 11")
    sem_r = {"control": 10, "checkbox": 4, "chip": 9999, "card": 16, "popover": 12, "dialog": 20}
    for k, v in sem_r.items():
        if px(T.get(f"rounded.{k}")) != v:
            fail("g", f"rounded.{k} must be {v}")
    for k, v in {"control-sm": 32, "control-md": 36, "control-lg": 40, "control-touch": 44}.items():
        if px(T.get(f"sizes.{k}")) != v:
            fail("g", f"sizes.{k} must be {v}")
    for k, (s, l) in {"xs": (12, 16), "sm": (13, 20), "ui": (14, 20), "body": (16, 24), "lg": (18, 28), "xl": (20, 28), "2xl": (24, 32), "3xl": (28, 36), "4xl": (36, 40)}.items():
        e = tree["typography"][k]
        if (px(T.resolve(e["fontSize"])), px(T.resolve(e["lineHeight"]))) != (s, l):
            fail("g", f"typography.{k} must be {s}/{l}")
    for k, e in tree["typography"].items():
        if T.resolve(e["fontWeight"]) not in ("400", "500"):
            fail("g", f"typography.{k}: weight must be 400 or 500 (one regular weight; medium for the few labels and figures that must stand out)")
    # popover above dialog: AG-00's decision of 5 Dec 2026 (11 §7.3 still lists popover 30, dialog 40)
    for k, v in {"base": "0", "sticky": "10", "banner": "20", "dialog": "30", "popover": "40", "skiplink": "50"}.items():
        if T.get(f"z.{k}") != v:
            fail("g", f"z.{k} must be {v}")
    for k, v in {"fast": "120ms", "base": "160ms", "slow": "200ms", "ease": "cubic-bezier(0.2, 0, 0, 1)", "ease-exit": "cubic-bezier(0.4, 0, 1, 1)"}.items():
        if T.get(f"motion.{k}") != v:
            fail("g", f"motion.{k} must be {v}")
    shadows = {"shadow-0": "none", "shadow-1": "0 1px 2px rgba(16, 24, 40, 0.04), 0 4px 12px -2px rgba(16, 24, 40, 0.04)", "shadow-2": "0 12px 32px -4px rgba(16, 24, 40, 0.12), 0 2px 6px rgba(16, 24, 40, 0.04)", "shadow-3": "0 24px 56px -8px rgba(16, 24, 40, 0.18), 0 4px 12px rgba(16, 24, 40, 0.06)"}
    for k, v in shadows.items():
        if T.get(f"elevation.{k}") != v:
            fail("g", f"elevation.{k} must be {v}")
    if (bp.get("sm"), bp.get("lg")) != (600.0, 1024.0):
        fail("g", "breakpoints must be 600 and 1024 (09 §10.5)")
    for k in ("header-height", "side-panel-width", "content-max", "gutter"):
        if k not in tree["layout"]:
            fail("g", f"layout.{k} is a required layout name (11 §8)")
    if T.get("shape.corner") != "round":
        fail("g", "shape.corner must be round in v1")
    for k in ("motion-fast", "motion-base", "motion-slow"):
        if not any(n == f"--{k}" and v == "0ms" for n, _, v in media.get("reduced-motion", [])):
            fail("g", f"reduced motion must set --{k} to 0ms")
    # derivations
    tables.append("## Colour derivations\n")
    tables.append("| Primitive | Declared | Derivation (CSS) | Computed |")
    tables.append("|---|---|---|---|")
    for k, raw in tree.get("derivations", {}).items():
        m = re.fullmatch(r"\s*(\{[^}]+\})\s+(\d+(?:\.\d+)?)%\s+(\{[^}]+\})\s*", raw)
        if not m:
            fail("g", f"derivations.{k}: cannot read {raw!r}")
            continue
        a = parse_colour(T.resolve(m.group(1)))
        b = parse_colour(T.resolve(m.group(3)))
        got = hexof(mix(a, float(m.group(2)) / 100, b))
        decl = T.get(f"colors.{k}").upper()
        ok = got == decl
        say(f"  {k:<10} declared {decl}, color-mix(in srgb, {hexof(a)} {m.group(2)}%, {hexof(b)}) = {got}  {'PASS' if ok else 'FAIL'}")
        tables.append(f"| `--{k}` | {decl} | `color-mix(in srgb, {hexof(a)} {m.group(2)}%, {hexof(b)})` | {got} |")
        if not ok:
            fail("g", f"derivations.{k}: declared {decl}, computed {got}")
    tables.append("")
    # primitives: hex literals, each used by a semantic token; semantic tokens reference primitives
    used = set()
    for k, v in colours.items():
        if PRIMITIVE_RE.match(k):
            if not re.fullmatch(r"#[0-9A-F]{6}", v):
                fail("g", f"colors.{k}: a primitive must be an upper-case hex literal")
        else:
            r = full_ref(v)
            if r:
                if not PRIMITIVE_RE.match(r.split(".")[-1]):
                    fail("g", f"colors.{k}: semantic colours reference primitives, not other semantic tokens")
                used.add(r.split(".")[-1])
            elif not re.fullmatch(r"rgba\(16, 24, 40, 0?\.\d+\)", v):
                fail("g", f"colors.{k}: raw value; reference a primitive (or use ink rgba for overlays)")
    for k in colours:
        if PRIMITIVE_RE.match(k) and k not in used:
            fail("g", f"colors.{k} is not used by any semantic token (include only steps actually used)")
    say(f"  primitives: {sum(1 for k in colours if PRIMITIVE_RE.match(k))}, all used; semantic colours: {sum(1 for k in colours if not PRIMITIVE_RE.match(k))}")
    if not any(f.startswith("[g]") for f in FAILURES):
        say("  ok: scales, semantic radii, control sizes, type scale, weights, z, motion, shadows, breakpoints and layout names match the baselact")

    # ================================================================ tables.md
    if tables_dir:
        md = ["# Token tables (generated by build_tokens.py from DESIGN.md; do not edit by hand)\n"]
        md.append("## Colour primitives\n")
        md.append("| Token | Value | Source |")
        md.append("|---|---|---|")
        for k, v in colours.items():
            if PRIMITIVE_RE.match(k):
                md.append(f"| `--{k}` | {v} | {comments.get(('colors', k), '')} |")
        md.append("\n## Semantic colours\n")
        md.append("| Token | References | Value |")
        md.append("|---|---|---|")
        for k, v in colours.items():
            if not PRIMITIVE_RE.match(k):
                r = full_ref(v)
                md.append(f"| `--color-{k}` | {('`--' + r.split('.')[-1] + '`') if r else '-'} | {T.get('colors.' + k)} |")
        md.append("\n## Font\n")
        md.append("| Token | Value |")
        md.append("|---|---|")
        for k, v in tree["font"].items():
            md.append(f"| `--font-{k}` | `{v}` |")
        md.append("\n## Corner shape\n")
        md.append("| Token | Value | Note |")
        md.append("|---|---|---|")
        md.append(f"| `--corner-shape` | {T.get('shape.corner')} | squircle switch: {T.get('shape.squircle-when-supported')} (D93) |")
        md.append("\n## Typography\n")
        md.append("| Style | Custom properties | Family | Size / line-height | Weight | Tracking |")
        md.append("|---|---|---|---|---|---|")
        for k, e in tree["typography"].items():
            fam = "mono" if T.resolve(e["fontFamily"]) == T.get("font.mono") else "sans"
            extra = ", tabular" if "fontVariantNumeric" in e else ""
            md.append(f"| {k} | `--text-{k}`, `-lh`, `-weight`, `-tracking`, `-family` | {fam}{extra} | {fmt_px(px(T.resolve(e['fontSize'])))}/{fmt_px(px(T.resolve(e['lineHeight'])))} | {T.resolve(e['fontWeight'])} | {T.resolve(e['letterSpacing'])} |")
        for title, group, prefix in (("Spacing", "spacing", "--space-"), ("Radius", "rounded", "--radius-"), ("Sizes", "sizes", "--size-"), ("Icon strokes", "icons", "--size-icon-"), ("Elevation", "elevation", "--"), ("Z-index", "z", "--z-"), ("Motion", "motion", "--motion-"), ("Layout", "layout", "--layout-"), ("Breakpoints", "breakpoints", "--breakpoint-")):
            md.append(f"\n## {title}\n")
            md.append("| Token | Value | Note |")
            md.append("|---|---|---|")
            for k, v in tree[group].items():
                r = full_ref(v)
                shown = f"`var({css_name(tuple(r.split('.')))})` = {T.get(group + '.' + k)}" if r else v
                md.append(f"| `{prefix}{k}` | {shown} | {comments.get((group, k), '')} |")
        md.append("\n## Media overrides\n")
        md.append("| Context | Query | Token | Value |")
        md.append("|---|---|---|---|")
        for ctx, items in media.items():
            for name, value, res in items:
                md.append(f"| {ctx} | `{media_queries[ctx]}` | `{name}` | `{value}` ({res}) |")
        md.append("")
        md.extend(tables)
        tpath = tables_dir.rstrip("/") + "/tables.md"
        with open(tpath, "w", encoding="utf-8") as f:
            f.write("\n".join(md) + "\n")
        say(f"\n  wrote {tpath}")

    return finish(1 if FAILURES else 0)


def finish(code):
    say("\n" + "=" * 78)
    if FAILURES:
        say(f"FAILED: {len(FAILURES)} problem(s)")
        for f in FAILURES:
            say("  " + f)
    else:
        say("ALL CHECKS PASSED: (a) contrast, (b) nesting, (c) control heights, (d) grid, (e) components, (f) ladder, (g) baseline")
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))
