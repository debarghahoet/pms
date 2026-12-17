// @vitest-environment happy-dom
// The page-shape hint (routing/pageHint.ts): what the first paint reads to draw a role's skeleton.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearPageHint, hintedSession, pageHint, parsePageHint, roleKey } from './pageHint.ts';

const cookie = (value: unknown): string => `a=b; __Host-pms_ui=${encodeURIComponent(JSON.stringify(value))}; z=y`;

afterEach(() => clearPageHint());

describe('the page-shape hint', () => {
  it('reads capabilities and viewing from the cookie, and nothing else', () => {
    expect(parsePageHint(cookie({ c: ['workspace.manager', 'team.my_team'], v: false }))).toEqual({ capabilities: ['workspace.manager', 'team.my_team'], viewing: false, viewingUntil: null });
    expect(parsePageHint(cookie({ c: [], v: true, x: '2100-01-01T00:30:00.000Z' }))).toEqual({ capabilities: [], viewing: true, viewingUntil: '2100-01-01T00:30:00.000Z' });
  });

  it('counts a viewing only while its end is still ahead, so no bar is drawn that would go', () => {
    const until = '2026-12-17T10:30:00.000Z';
    const before = Date.parse('2026-12-17T10:00:00.000Z');
    expect(parsePageHint(cookie({ c: [], v: true, x: until }), before)?.viewing).toBe(true);
    expect(parsePageHint(cookie({ c: [], v: true, x: until }), Date.parse(until))).toEqual({ capabilities: [], viewing: false, viewingUntil: null });
    expect(parsePageHint(cookie({ c: [], v: true }), before)).toEqual({ capabilities: [], viewing: false, viewingUntil: null }); // a hint from before the end was kept
  });

  it.each([['no cookie', 'a=b'], ['not JSON', '__Host-pms_ui=%7Bnope'], ['an unknown capability', cookie({ c: ['root'], v: false })], ['no viewing flag', cookie({ c: [] })], ['a list that is not one', cookie({ c: 'workspace.admin', v: false })]])(
    'is no hint for %s: the skeleton is drawn for nobody, never an error',
    (_name, value) => {
      expect(parsePageHint(value)).toBeUndefined();
    },
  );

  it('draws a skeleton for the hinted role, and for nobody without one; the role key tells two roles apart', () => {
    expect(hintedSession().capabilities).toEqual([]);
    expect(hintedSession().viewingAs).toBeNull();
    // a `__Host-` cookie is not kept over the test's plain http origin, so the page's cookie string is given
    const jar = vi.spyOn(document, 'cookie', 'get').mockReturnValue(cookie({ c: ['workspace.admin'], v: true, x: '2100-01-01T00:30:00.000Z' }));
    expect(pageHint()).toEqual({ capabilities: ['workspace.admin'], viewing: true, viewingUntil: '2100-01-01T00:30:00.000Z' });
    expect(hintedSession().capabilities).toEqual(['workspace.admin']);
    expect(hintedSession().viewingAs).not.toBeNull();
    expect(roleKey(pageHint())).toBe(roleKey(hintedSession())); // a right hint is the same role as the session that follows: the skeleton is not redrawn
    expect(roleKey(undefined)).not.toBe(roleKey(pageHint()));
    jar.mockRestore();
  });
});
