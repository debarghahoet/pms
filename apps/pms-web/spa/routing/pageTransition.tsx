// A page change's cross-fade (docs/dev/workspace-ui.md): the router runs each change of page inside the browser's
// view transition, and `PageOutlet` is the one box that takes part, so the page's content fades while the header and
// everything else in the shell stays as it is. pageTransition.module.css has the timing (--motion-base, opacity
// only) and takes the whole thing away under reduced motion. A browser without view transitions swaps at once.
import type { AnyRoute, RouterOptions } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import styles from './pageTransition.module.css';

// this router's option type is not exported by name, so it is read from the option that takes it
type ViewTransitionOptions = Exclude<NonNullable<RouterOptions<AnyRoute, 'never'>['defaultViewTransition']>, boolean>;
type LocationChange = Parameters<Extract<ViewTransitionOptions['types'], (...args: never[]) => unknown>>[0];

/** The transition type a page change runs under, for a stylesheet that wants to tell it apart. */
export const PAGE_TRANSITION_TYPE = 'page';

/** A guided tour is on the screen (the kit's Tour, in a portal of its own). */
const tourShowing = (): boolean => typeof document !== 'undefined' && document.querySelector('[data-component="tour"]') !== null;

/**
 * Whether a navigation cross-fades. A change of page does. The first page of a visit doesn't (there is nothing to
 * fade from), and neither does a change of query string or hash alone: a tab, a filter or a panel over the page
 * changes the page in place, and has its own motion where it has any. Nor does any change while a guided tour is on
 * the screen: the browser draws a view transition's pictures above everything, the tour's dim included, so the page
 * would flash bright under it; the tour fades its own spotlight and card between steps instead.
 */
export function pageTransitionTypes({ fromLocation, pathChanged }: { fromLocation?: LocationChange['fromLocation'] | undefined; pathChanged: boolean }): string[] | false {
  return fromLocation !== undefined && pathChanged && !tourShowing() ? [PAGE_TRANSITION_TYPE] : false;
}

/** The router's `defaultViewTransition` (router.tsx's ROUTER_OPTIONS). */
export const PAGE_TRANSITION = { types: pageTransitionTypes } as const satisfies ViewTransitionOptions;

/** The box a layout puts its page in: what a page change cross-fades. One a document, so only a layout renders it. */
export function PageOutlet({ children }: { children?: ReactNode }): ReactNode {
  return (
    <div className={styles.outlet} data-page-outlet="">
      {children}
    </div>
  );
}
