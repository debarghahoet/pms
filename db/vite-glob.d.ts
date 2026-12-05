// `import.meta.glob` is Vite's, which runs the Worker tests (vitest.config.ts). db/migrations.ts uses it to
// read the migration files as text; the Worker tsconfig doesn't load Vite's client types, so it is declared here.
interface ImportMeta {
  glob<T = unknown>(
    pattern: string | readonly string[],
    options: { readonly query?: string; readonly import?: string; readonly eager: true },
  ): Record<string, T>;
}
