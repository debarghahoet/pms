/** The page's language: index.html's `lang` (09 §10.2), and the locale React Aria formats dates and numbers for. */
export const APP_LOCALE = 'en-IN';

/**
 * React Aria's string tables kept in the bundle by `@react-aria/optimize-locales-plugin`.
 *
 * React Aria ships its English strings only as `en-US`. For `en-IN` it finds no exact table, then takes the
 * first table of the same language, which is `en-US`. The plugin keeps a table only when its language and,
 * if a region is given here, its region match, so listing `en-IN` would drop `en-US` and leave no strings.
 */
export const REACT_ARIA_LOCALES = ['en-US'] as const;
