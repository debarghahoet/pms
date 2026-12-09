"""Negative and edge tests for build_tokens.py's YAML subset and references. Run: python3 -I parser_selftest.py <path to build_tokens.py>"""
import importlib.util, sys
spec = importlib.util.spec_from_file_location("bt", sys.argv[1]); bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
ok = True
def expect_ok(text, check):
    global ok
    tree, _ = bt.parse_yaml_subset(text)
    if not check(tree): ok = False; print("FAIL ok-case:", text.replace("\n", " | "), tree)
def expect_err(text, why, resolve=None):
    global ok
    try:
        tree, _ = bt.parse_yaml_subset(text)
        if resolve:
            bt.Tokens(tree).get(resolve)
        ok = False; print("FAIL: no error for", why)
    except (bt.ParseError, ValueError) as e:
        print(f"  ok: {why}: {e}")
expect_ok('a:\n  b: "#106CF7"   # comment with # hash\n', lambda t: t["a"]["b"] == "#106CF7")
expect_ok("s:\n  0-5: 2px\n  2xl: 24px\n", lambda t: t["s"]["0-5"] == "2px" and t["s"]["2xl"] == "24px")
expect_ok("f:\n  sans: \"Manrope, 'Segoe UI', sans-serif\"\n", lambda t: t["f"]["sans"] == "Manrope, 'Segoe UI', sans-serif")
expect_ok("f:\n  q: 'it''s'\n  e: \"say \\\"hi\\\"\"\n", lambda t: t["f"]["q"] == "it's" and t["f"]["e"] == 'say "hi"')
expect_ok('r:\n  "0": 0px\n  u: cubic-bezier(0.2, 0, 0, 1) # easing\n', lambda t: t["r"]["0"] == "0px" and t["r"]["u"] == "cubic-bezier(0.2, 0, 0, 1)")
expect_err("a:\n  b: 1\n  b: 2\n", "duplicate key")
expect_err("a:\nb: 1\n", "key with no value")
expect_err("a:\n  - x\n", "list")
expect_err('a:\n  b: "unterminated\n', "unterminated string")
expect_err('a:\n  b: "x" trailing\n', "text after quoted value")
expect_err("a:\n\tb: 1\n", "tab indentation")
expect_err('c:\n  x: "{c.y}"\n', "unresolved reference", resolve="c.x")
expect_err('c:\n  x: "{c.y}"\n  y: "{c.x}"\n', "circular reference", resolve="c.x")
expect_err('c:\n  x: "{c.m}"\n  m:\n    k: 1\n', "reference to a map", resolve="c.x")
print("PARSER SELF-TEST", "PASSED" if ok else "FAILED"); sys.exit(0 if ok else 1)
