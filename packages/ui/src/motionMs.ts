/**
 * A CSS time as milliseconds: "160ms", "0.2s" and ".16s" (the browser's own serialisation of a computed `--motion-*` token is
 * `.16s`, not `160ms`). NaN where the text is not a time, so a caller reads it as "no motion", never as a number of seconds
 * taken for milliseconds (`parseFloat('.16s')` is 0.16, a cut).
 */
export function timeToMs(raw: string): number {
  const parsed = /^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)$/i.exec(raw.trim());
  if (parsed === null) return Number.NaN;
  const value = Number(parsed[1]);
  return parsed[2]?.toLowerCase() === 's' ? value * 1000 : value;
}

/**
 * A motion token as the page has it now, in ms: read where it is in force (reduced motion makes every one 0). NaN where the token is
 * not there (no stylesheet, no document), which callers read as no motion. The one place a `--motion-*` token becomes a number.
 */
export function motionTokenMs(name: string, node?: Element): number {
  if (typeof document === 'undefined') return Number.NaN;
  return timeToMs(getComputedStyle(node ?? document.documentElement).getPropertyValue(name));
}
