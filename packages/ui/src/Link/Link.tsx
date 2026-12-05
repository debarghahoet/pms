import type { ReactElement, ReactNode, Ref } from 'react';
import { Link as AriaLink, type LinkProps as AriaLinkProps } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Link.module.css';

type Shared = Omit<AriaLinkProps, 'children' | 'className' | 'style' | 'href' | 'target' | 'rel' | 'isDisabled'> & {
  /** Names the destination (09 §9.1), never "click here". */
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLAnchorElement>;
};

type Variant =
  /** In running text: underlined, so not colour alone (WCAG 1.4.1). The default. */
  | { variant?: 'inline'; href: string; goTo?: undefined }
  /** On its own, for navigation ("Open the guide"); `goTo` adds the trailing chevron ("Who sees what", 09 §6). */
  | { variant: 'standalone'; href: string; goTo?: boolean }
  /** Back to the parent page, with a leading chevron; PageHeader's. */
  | { variant: 'back'; href: string; goTo?: undefined }
  /** An `https` evidence or guide link: opens a new tab and says so (09 §8.5, UX-10). */
  | { variant: 'external'; href: `https://${string}`; goTo?: undefined };

export type LinkProps = Shared & Variant;

/** The visible suffix of an external link, so the new tab is never a surprise (09 §8.5). */
export const NEW_TAB_SUFFIX = ' (opens in a new tab)';

/** CMP-02, on React Aria's Link, which navigates through the app's RouterProvider. */
export function Link(props: LinkProps): ReactElement {
  const { children, variant = 'inline', goTo, className, ref, ...rest } = props;
  const external = variant === 'external';
  return (
    <AriaLink
      {...rest}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      {...(ref ? { ref } : {})}
      className={cx(styles.root, className)}
      data-component="link"
      data-variant={variant}
    >
      {variant === 'back' ? <Icon name="chevron" direction="left" /> : null}
      {children}
      {external ? NEW_TAB_SUFFIX : null}
      {goTo ? <Icon name="chevron" direction="right" /> : null}
    </AriaLink>
  );
}
