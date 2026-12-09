/** Whether the person has asked for no motion. Where the browser can't say, motion is allowed. */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
