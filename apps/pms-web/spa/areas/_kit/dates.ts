// Short date words for chart axes: "9 Dec" for a business date and "Dec" for a month (`YYYY-MM`), always in UTC, because a
// business date has no time of day and must not move with the browser's zone.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTH_LONG = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' });

/** "9 Dec" for `2026-12-09`. */
export const shortDay = (date: string): string => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1] ?? ''}`;
/** "Dec" for `2026-12`. */
export const shortMonth = (month: string): string => MONTHS[Number(month.slice(5, 7)) - 1] ?? '';
/** "December 2026" for `2026-12`. */
export const longMonth = (month: string): string => MONTH_LONG.format(Date.parse(`${month}-01T00:00:00Z`));
