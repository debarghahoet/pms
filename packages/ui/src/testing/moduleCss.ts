/**
 * A CSS module's source without its comments, read from disk: Vitest turns a CSS import into an empty module. Pass
 * `new URL('./Name.module.css', import.meta.url)` from the test. The same reading as AppShell's test.
 */
export async function moduleCss(url: URL): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(url.pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The declarations of every rule whose selector is exactly `selector`, in source order. */
export function declarations(source: string, selector: string): string[] {
  const escaped = selector.replace(/[.():[\]"]/g, '\\$&');
  return [...source.matchAll(new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`, 'g'))].map((match) => match[1] ?? '');
}
