// Words for counts, made one way for every screen: "2 talking points", never "0 talking points" in a list of counts.
// A machine-made line names a zero as readily as a figure; a person says only what is there.

/** "1 talking point", "2 talking points". */
export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** One kind of thing counted: how many, and its name in the singular and the plural. */
export type Counted = readonly [count: number, one: string, many: string];

/**
 * Several counted things as one phrase, leaving out those with none: "2 talking points, 1 action item", "1 action item", "1 talking point and 2 action
 * items" with `last: ' and '`. Returns `null` when every count is zero, so the caller says its own "Nothing open" and no line ever reads "0 and 0".
 */
export function countedList(parts: readonly Counted[], last = ', '): string | null {
  const present = parts.filter(([count]) => count > 0).map(([count, one, many]) => plural(count, one, many));
  if (present.length === 0) return null;
  if (present.length === 1) return present[0] as string;
  return `${present.slice(0, -1).join(', ')}${last}${present[present.length - 1]}`;
}
