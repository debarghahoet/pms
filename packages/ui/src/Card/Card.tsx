import { type ReactElement, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link as AriaLink } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Drawer } from '../Drawer/Drawer.tsx';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { InfoTip } from '../InfoTip/InfoTip.tsx';
import { Menu, type MenuAction } from '../Menu/Menu.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import styles from './Card.module.css';

/** A card's expand button: opens a full-width Drawer with the card's content larger, and its data as a table under it. */
export interface CardExpand {
  /** The button's name: "Expand Goal progress". */
  label: string;
  /** The drawer's title. The card's heading when that is a string. */
  title?: string;
  /** What the drawer shows: the chart or list larger. The card's own body by default. */
  content?: ReactNode;
  /** The same data as a table (a DataTable), under the content. */
  table?: ReactNode;
  /** The heading over the table. "Data" by default. */
  tableTitle?: string;
}

interface Shared {
  /**
   * The definition of what the card shows, in one or two plain sentences: an info icon after the title, whose tooltip holds it (hover,
   * keyboard focus or a press). Use it instead of `description`, which stays for the few cards whose line is a fact, not a definition.
   */
  info?: string;
  /** One or two muted sentences under the heading. A definition goes in `info`, not here. */
  description?: ReactNode;
  /**
   * The header's right-hand slots, drawn in this fixed order whatever the order here: `actions` (a generic slot kept for older
   * callers), then `view` (a small SegmentedControl of two or three options), then `filter` (a search or a compact select, table cards
   * only), then `expand` (opens the content larger in a drawer), then `more` (the overflow menu). A variant fills the slots; it never
   * rearranges them.
   */
  view?: ReactNode;
  filter?: ReactNode;
  expand?: CardExpand;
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
   * A skeleton's card: the "more" button's place, drawn inert (it is no control until the loaded card brings its menu), so the header has the
   * box the loaded card's has from the first paint.
   */
  moreHeld?: boolean;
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
 * A surface: canvas, a hairline, the card radius. Its header is one skeleton: the title, an optional info icon after it, and on the
 * right, in a fixed order, a view switch, a search or filter, an expand button and an overflow menu (a variant fills the slots, it never
 * rearranges them). Below it the body, then an optional footer.
 *
 * Usage: `<Card fixed heading="Goal progress" info="The average progress of your goals." view={<SegmentedControl .../>} expand={{ label: 'Expand Goal progress', table: <DataTable .../> }} more={...}>chart</Card>` An interactive card puts one link in its heading and stretches
 * it over the card, so the link's name is the heading and nothing interactive is nested.
 */
export function Card(props: CardProps): ReactElement {
  const { heading, description, children, footer, actions, headingLevel = 2, padding = 'md', as: Root = 'div', className, icon, more, moreHeld = false, fixed = false, info, view, filter, expand } = props;
  const headingId = useId();
  const [expanded, setExpanded] = useState(false);
  const name = typeof heading === 'string' ? heading : undefined;
  // the title fades out at its edge only when it does not fit (a short title is not faded); the whole text stays in the page and in its tooltip
  const title = useRef<HTMLHeadingElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const node = title.current;
    if (node === null) return undefined;
    const read = (): void => setClipped(node.scrollWidth > node.clientWidth + 1);
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [heading]);
  const Heading = `h${headingLevel}` as const;
  const interactive = props.variant === 'interactive';
  const hasHeader = Boolean(heading) || Boolean(description) || Boolean(actions) || Boolean(more) || moreHeld || Boolean(view) || Boolean(filter) || expand !== undefined;
  const hasControls = Boolean(actions) || Boolean(view) || Boolean(filter) || expand !== undefined || Boolean(more) || moreHeld;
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
              <div className={styles.titleLine}>
                <Heading ref={title} className={styles.heading} id={headingId} {...(clipped ? { 'data-clipped': '' } : {})} {...(typeof heading === 'string' ? { title: heading } : {})}>
                  {interactive ? <AriaLink href={props.href} className={cx(styles.link)}>{heading}</AriaLink> : heading}
                </Heading>
                {info ? <div className={styles.slot} data-slot="info"><InfoTip label={name ? `About ${name}` : 'About this card'}>{info}</InfoTip></div> : null}
              </div>
            ) : null}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {hasControls ? (
            <div className={styles.actions}>
              {actions ? <div className={styles.slot} data-slot="actions">{actions}</div> : null}
              {view ? <div className={styles.slot} data-slot="view">{view}</div> : null}
              {filter ? <div className={styles.slot} data-slot="filter">{filter}</div> : null}
              {expand ? (
                <div className={styles.slot} data-slot="expand">
                  <Button variant="quiet" size="sm" shape="icon" aria-label={expand.label} aria-haspopup="dialog" onPress={() => setExpanded(true)}>
                    <Icon name="maximize" />
                  </Button>
                </div>
              ) : null}
              {moreHeld && !more ? (
                <div className={styles.slot} data-slot="more" inert aria-hidden="true">
                  <Menu kind="more" label="" items={[]} align="end" />
                </div>
              ) : null}
              {more ? (
                <div className={styles.slot} data-slot="more">
                  <Menu kind="more" label={more.label} items={more.items} {...(more.onAction ? { onAction: more.onAction } : {})} align="end" />
                </div>
              ) : null}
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
      {expand ? (
        <Drawer title={expand.title ?? name ?? expand.label} size="full" isOpen={expanded} onOpenChange={setExpanded}>
          <div className={styles.expanded} data-component="card-expanded">
            <div className={styles.expandedBody}>{expand.content ?? children}</div>
            {expand.table ? (
              <section className={styles.expandedTable} aria-label={expand.tableTitle ?? 'Data'}>
                <h3 className={styles.expandedTitle}>{expand.tableTitle ?? 'Data'}</h3>
                {expand.table}
              </section>
            ) : null}
          </div>
        </Drawer>
      ) : null}
    </Root>
  );
}
