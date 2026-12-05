/** Joins class names, skipping the absent ones (a CSS Module's class is `string | undefined` here). */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
