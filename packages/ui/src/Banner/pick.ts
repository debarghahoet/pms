// How BannerStack and NoticeBar read their children: the elements themselves, in a Fragment or an array. Plain code, no component.
import { Children, Fragment, type ReactElement, type ReactNode, isValidElement } from 'react';

export interface Picked<P> {
  key: string;
  element: ReactElement<P>;
  props: P;
}

/**
 * The containers read their children's kinds, so a child must be the element itself: a Banner (or
 * Notice), or a Fragment or array of them; `null` and `false` are skipped. A wrapper component can't
 * be read before it renders, so anything else throws, as React Router does for a stray child of
 * `<Routes>`: banners are decided at route render, so the first render of that route shows it.
 */
export function pick<P>(children: ReactNode, type: (props: P) => ReactElement, container: string, prefix = ''): Picked<P>[] {
  const out: Picked<P>[] = [];
  for (const child of Children.toArray(children)) {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      out.push(...pick(child.props.children, type, container, `${prefix}${String(child.key)}/`));
    } else if (isValidElement<P>(child) && child.type === type) {
      out.push({ key: `${prefix}${String(child.key)}`, element: child, props: child.props }); // a path key: unique across Fragments
    } else {
      throw new TypeError(`${container} takes ${type.name} elements directly, or in a Fragment; render a wrapper's banner in place.`);
    }
  }
  return out;
}
