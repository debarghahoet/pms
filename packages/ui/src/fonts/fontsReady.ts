// Manrope before the first layout (D90, 11 §12.1, LS-11). The fallback is metric-matched, but no fallback matches every
// string's width, so a font that lands after text is laid out moves that text, and whatever sits beside it, by a pixel or
// two: a layout shift, which the product's CLS gate forbids. font-display cannot prevent it (optional leaves later text in
// a different font from the text before it, and that shifts too). So the app starts rendering once the font is here, and
// after a bound, so a font that never comes does not leave a blank page.

/** The longest the first render waits for the font. A same-origin 25 kB file arrives in tens of milliseconds, so this only matters on a bad link. */
export const FONTS_READY_MS = 5000;

/** Both faces: the Latin file for every screen, and the Latin extended file for the rupee sign, which a screen shows only once its data is in. */
const FACES: readonly string[] = [' ', '₹'];

/**
 * Resolves when Manrope (the Latin file and the Latin extended file) is loaded, or has failed, or after `timeoutMs`;
 * at once where the browser has no font loading API. Never rejects.
 */
export function fontsReady(timeoutMs: number = FONTS_READY_MS): Promise<void> {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    const loads = FACES.map((text) => fonts.load('400 1em Manrope', text).then(() => undefined, () => undefined));
    void Promise.all(loads).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
