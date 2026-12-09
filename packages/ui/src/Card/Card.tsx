import { type ReactElement, type ReactNode, useId } from 'react';
import { Link as AriaLink } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { Menu, type MenuAction } from '../Menu/Menu.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import styles from './Card.module.css';

interface Shared {
  /** One or two muted sentences under the heading. */
  description?: ReactNode;
  /** The body. */
  children?: ReactNode;
  /** A last row under a hairline: secondary links, a total, a timestamp. */
  footer?: ReactNode;
  /** The heading's level, so it fits the page's outline; the look is the same. Default 2. */
  headingLevel?: 2 | 3 | 4;
  /** A 32 px rounded tile before the heading, holding one drawing: what the card is about. Decorative. */
  icon?: IconName;
  /**
   * The card's "more" menu: a round three-dot button at the header's end (always the top right). Real actions only, such as
   * Open or Download CSV; `label` names the button ("More for Goal progress").
   */
  more?: { label: string; items: readonly MenuAction[]; onAction?: (id: string) => void };
  /**
   * The card is as tall as the row it sits in (the grid sets the height), and what does not fit scrolls inside its body, under a
   * header and over a footer that stay put. The card never grows to its content.
   */
  fixed?: boolean;
  /** md (20) by default; sm (16) for dense grids and cards inside a column. */
  padding?: 'sm' | 'md';
  /** The element: `section` is named by the heading; `li` for a list of cards. Default `div`. */
  as?: 'div' | 'section' | 'li';
  className?: string;
}

type Variant =
  /** A surface. `actions` sit at the heading's end (buttons, a menu). */
  | { variant?: 'plain'; heading?: ReactNode; href?: undefined; actions?: ReactNode }
  /** The whole card is one link, named by its heading. Controls in `actions` or `footer` stay clickable on their own; the body must hold none. */
  | { variant: 'interactive'; heading: string; href: string; actions?: ReactNode };

export type CardProps = Shared & Variant;

/**
 * A surface: canvas, a hairline, the card radius. Heading, description and actions make its header;
 * the footer sits under a hairline. An interactive card puts one link in its heading and stretches
 * it over the card, so the link's name is the heading and nothing interactive is nested.
 */
export function Card(props: CardProps): ReactElement {
  const { heading, description, children, footer, actions, headingLevel = 2, padding = 'md', as: Root = 'div', className, icon, more, fixed = false } = props;
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;
  const interactive = props.variant === 'interactive';
  const hasHeader = Boolean(heading) || Boolean(description) || Boolean(actions) || Boolean(more);
  return (
    <Root
      className={cx(styles.root, className)}
      data-component="card"
      data-variant={interactive ? 'interactive' : 'plain'}
      data-padding={padding}
      {...(fixed ? { 'data-fixed': '' } : {})}
      {...(Root === 'section' && heading ? { 'aria-labelledby': headingId } : {})}
    >
      {hasHeader ? (
        <div className={styles.header}>
          {icon ? (
            <span className={styles.tile} aria-hidden="true">
              <Icon name={icon} />
            </span>
          ) : null}
          <div className={styles.titles}>
            {heading ? (
              <Heading className={styles.heading} id={headingId} {...(typeof heading === 'string' ? { title: heading } : {})}>
                {interactive ? <AriaLink href={props.href} className={cx(styles.link)}>{heading}</AriaLink> : heading}
              </Heading>
            ) : null}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {actions || more ? (
            <div className={styles.actions}>
              {actions}
              {more ? <Menu kind="more" label={more.label} items={more.items} {...(more.onAction ? { onAction: more.onAction } : {})} align="end" /> : null}
            </div>
          ) : null}
          {interactive && !actions ? <Icon name="chevron" direction="right" className={cx(styles.go)} /> : null}
        </div>
      ) : null}
      {children === undefined || children === null || children === false ? null : (
        <div className={styles.body}>
          {fixed ? <ScrollArea aria-label={typeof heading === 'string' ? heading : 'Card'}>{children}</ScrollArea> : children}
        </div>
      )}
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </Root>
  );
}
