/**
 * A CSS module's source without its comments, read from disk: Vitest turns a CSS import into an empty module. Pass
 * `new URL('./Name.module.css', import.meta.url)` from the test. Vite rewrites that pattern, when its first argument
 * is a literal, to a path from the project root (AppShell's test reads it that way); built from a variable, it stays
 * the file's absolute path. Both are read.
 */
export async function moduleCss(url: URL): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const path = decodeURIComponent(url.pathname);
  const source = await fs.readFile(path.startsWith(`${root}/`) ? path : `${root}${path}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The declarations of every rule whose selector is exactly `selector`, in source order. */
export function declarations(source: string, selector: string): string[] {
  const escaped = selector.replace(/[.():[\]"]/g, '\\$&');
  return [...source.matchAll(new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`, 'g'))].map((match) => match[1] ?? '');
}
