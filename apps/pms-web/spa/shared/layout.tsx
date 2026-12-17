// The workspace's page layout primitives (docs/dev/workspace-ui.md): a page with its header, sections, a card grid,
// and the three states every read has besides its data: loading, failed and empty. Every workspace page is built from
// these, so the pages line up and a page's skeleton stands in the boxes its data lands in.
import { Button, type ButtonProps, Card, Menu, SegmentedControl, EmptyState, Icon, type IconName, InlineMessage, PageHeader, type PageHeaderProps, type PlaceholderSpec, SKELETON_ROWS, SkeletonBar, SkeletonNow, cx } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactElement, type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { TryAgain } from '../routing/outcomes.tsx';
import { PAGE_STATES } from './copy.ts';
import styles from './layout.module.css';

export type PageWidth = 'wide' | 'measure';

export interface PageProps extends Omit<PageHeaderProps, 'purpose'> {
  /** What the screen is for, in the reader's words (ui-standards 5.8): one muted line under the title, drawn in the skeleton too. Required on every page. */
  purpose: string;
  /** `wide` for dashboards and lists (the shell's content box, fluid below it); `measure` for forms and reading. */
  width?: PageWidth;
  /**
   * The page is its own skeleton: its body is marked busy and shown as loading. Give it the loaded page's boxes with
   * `SkeletonBar`s where the data's words will be.
   */
  busy?: boolean;
  /** The page's sections, 32 apart. */
  children?: ReactNode;
}

/**
 * True from the moment a skeleton page leaves the screen until the end of the commit that removed it, which is when the page that
 * replaces it is drawn: data arriving. The content then only fades in (Motion: the skeleton's boxes are the content's boxes). A page
 * drawn with its data at once (a visit to cached data) does not fade, and nor does a change of page whose own cross-fade is running,
 * so nothing animates twice. A skeleton leaves in a layout effect's clean-up, which React runs before the layout effects of whatever
 * the same commit draws, and the microtask ends the window once the commit is over.
 */
let skeletonLeft = false;

/** A page change's cross-fade is in the air: the browser's view transition of the router (routing/pageTransition.tsx). */
function pageTransitionRunning(): boolean {
  try {
    return document.documentElement.matches(':active-view-transition-type(page)');
  } catch {
    return false; // a browser without view transition types has no such cross-fade
  }
}

/**
 * Runs the arrive fade (motion.css's `[data-motion="arrive"]`: opacity, `--motion-fast`) on `element` once, from its first frame. The
 * attribute is taken off again when the fade ends, so a later reveal of the same page never replays it.
 */
function arrive(element: HTMLElement): void {
  if (element.hasAttribute('data-motion')) {
    element.removeAttribute('data-motion');
    void element.offsetWidth; // the style is read once without the animation, so setting it again restarts it
  }
  element.setAttribute('data-motion', 'arrive');
  const done = (): void => {
    element.removeAttribute('data-motion');
    element.removeEventListener('animationend', done);
    element.removeEventListener('animationcancel', done);
  };
  element.addEventListener('animationend', done);
  element.addEventListener('animationcancel', done);
}

/** A page: its header (the one `<h1>`, which also names the tab), then its sections. */
export function Page({ width = 'wide', busy = false, children, ...header }: PageProps): ReactElement {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (busy) {
      return () => {
        skeletonLeft = true;
        queueMicrotask(() => {
          skeletonLeft = false;
        });
      };
    }
    // at the page's first draw, and again when the browser reveals it from under its skeleton (a change of quarter keeps the page
    // mounted, hidden, while the skeleton is up): this commit is data arriving if a skeleton left in it
    if (skeletonLeft && body.current && !pageTransitionRunning()) arrive(body.current);
    return undefined;
  }, [busy]);
  return (
    <div className={styles.page} data-width={width} data-component="page">
      <PageHeader {...header} />
      <div ref={body} className={styles.body} {...(busy ? { 'aria-busy': true, 'data-skeleton': 'shown' } : {})}>
        {/* a page's skeleton has been waited for already (the router's 300 ms, or the visit's first paint): its figures and tables show their bars with it */}
        {busy ? <SkeletonNow>{children}</SkeletonNow> : children}
      </div>
    </div>
  );
}

export interface SkeletonActionProps {
  variant?: ButtonProps['variant'];
  /** The icon the loaded button has before its words. */
  icon?: IconName;
  className?: string;
  /** The words the loaded button usually has: when the data gives it others they take the same box. */
  children: ReactNode;
}

/**
 * A header action as the loaded page draws it, in a page's skeleton: the same button, with its icon and its words, inert (it takes no
 * focus and does nothing), so its box and its look are final from the first paint and the loaded button only takes over its place.
 */
export function SkeletonAction({ variant = 'primary', icon, className, children }: SkeletonActionProps): ReactElement {
  return (
    <div style={{ display: 'contents' }} inert aria-hidden="true">
      <Button variant={variant} {...(className === undefined ? {} : { className })}>
        {icon ? <Icon name={icon} /> : null}
        {children}
      </Button>
    </div>
  );
}

/** A chart card's line-or-columns switch as the loaded card draws it, inert, for a skeleton card's `view` slot. */
export function SkeletonChartSwitch(): ReactElement {
  return (
    <div style={{ display: 'contents' }} inert aria-hidden="true">
      <SegmentedControl
        size="sm"
        aria-label=""
        value="area"
        onChange={() => undefined}
        options={[
          { id: 'area', label: 'Line', icon: 'line-chart', iconOnly: true },
          { id: 'columns', label: 'Columns', icon: 'chart', iconOnly: true },
        ]}
      />
    </div>
  );
}

/** A header's quiet "more actions" button as the loaded page draws it, inert, for a skeleton's header. */
export function SkeletonMore(): ReactElement {
  return (
    <div style={{ display: 'contents' }} inert aria-hidden="true">
      <Menu kind="more" label="" items={[]} align="end" />
    </div>
  );
}

export interface SectionProps {
  /** The section's `<h2>`. */
  title: string;
  /** One muted line under the title. */
  note?: ReactNode;
  /** One action for the section, a Button or a Link, at the row's end. */
  action?: ReactNode;
  /** A guided tour's landmark on the section, such as `goals.list` (docs/dev/workspace-ui.md, "Tour landmarks"). */
  tour?: string;
  children?: ReactNode;
}

/** A section of a page: a heading row, a control high whether or not it has an action, then the content. */
export function Section({ title, note, action, tour, children }: SectionProps): ReactElement {
  const titleId = useId();
  return (
    <section className={styles.section} aria-labelledby={titleId} data-tour={tour}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionWords}>
          <h2 id={titleId} className={styles.sectionTitle}>
            {title}
          </h2>
          {note ? <p className={styles.sectionNote}>{note}</p> : null}
        </div>
        {action ? <div className={styles.sectionAction}>{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export interface CardGridProps {
  /**
   * The most columns: 2, 3 or 4. The page sits beside the sidebar, so the grid holds as many equal columns as the page's
   * own width allows, up to this count, each at least 200 px wide (so 4 fit across at 1280 px; one column on a phone).
   */
  columns?: 2 | 3 | 4;
  /** Small tiles: each at least 160 px wide, so two across on a phone. */
  dense?: boolean;
  /** `list` when the cards are a list of like things: give each child as an `<li>`. */
  as?: 'div' | 'list';
  /** A guided tour's landmark on the grid, such as `goals.list` (docs/dev/workspace-ui.md, "Tour landmarks"). */
  tour?: string;
  className?: string;
  children?: ReactNode;
}

/** A grid of cards or tiles, every column the same width, 16 apart, as many columns as fit up to `columns`. */
export function CardGrid({ columns = 3, dense = false, as = 'div', tour, className, children }: CardGridProps): ReactElement {
  const props = { className: cx(styles.grid, className), 'data-columns': columns, 'data-dense': dense ? 'true' : undefined, 'data-tour': tour };
  // role="list": Safari drops a list's semantics when its markers are removed
  return as === 'list' ? (
    <ul role="list" {...props}>
      {children}
    </ul>
  ) : (
    <div {...props}>{children}</div>
  );
}

export interface PageErrorProps {
  /** What couldn't be read, in the page's words: "Your goals couldn't be loaded." */
  children?: ReactNode;
  /** `warning` when an earlier read is still on the page and may be out of date. */
  variant?: 'error' | 'warning';
  /** What the button runs. By default the route's loaders run again. */
  retry?: () => Promise<unknown>;
}

/**
 * A read that failed, in the page's place or above what an earlier read left. Why it failed is the shell's to say
 * (the notice bar, the sign-in flow); this says only that the page has no data, and its button reads again.
 */
export function PageError({ children, variant = 'error', retry }: PageErrorProps): ReactElement {
  const router = useRouter();
  const run = retry ?? (() => router.invalidate());
  // An out-of-date page is the answer to something the person did (a write, then the read after it failed), and the page
  // already shows: a polite status, so it is read out and not found only by reading on (the kit's `live`). A page that
  // failed to load has nothing else on it, and the route change has already named it.
  return (
    <InlineMessage
      variant={variant}
      live={variant === 'warning'}
      actions={<TryAgain run={run} label={PAGE_STATES.reload} pendingLabel={PAGE_STATES.reloading} />}
    >
      {children ?? (variant === 'error' ? PAGE_STATES.failed : PAGE_STATES.outOfDate)}
    </InlineMessage>
  );
}

export interface PageEmptyProps {
  /** The one muted line: what there is none of, as a plain sentence ("No goals this quarter yet."). */
  title: string;
  /** Not drawn: an empty panel is one line (ui-standards, Empty card). Kept in the type until every call site passes only `title`. */
  children?: ReactNode;
  /** At most one quiet action (`<Button variant="quiet">`): only when the person can fix the emptiness and the page header doesn't offer the same action. */
  action?: ReactNode;
  /**
   * The block size of this many 44 px rows. Default 6, a table card's skeleton (its header and five rows), so every empty
   * panel is one height and keeps the height of the list it stands in for (ui-standards, Empty card).
   */
  reserveRows?: number;
  /** The title's heading level: 2 in a page's body (the default), 3 inside a `Section`. */
  level?: 2 | 3;
  /** `compact`: the words and the action in one row, for a panel on a dashboard (the kit's EmptyState `size`). */
  size?: 'regular' | 'compact';
  /** The ghost behind the line, always chosen: `{ kind: 'rows' }` for a panel that stands alone, `false` inside a DataTable's `empty`, which draws the ghost in its own columns. */
  placeholder: PlaceholderSpec | false;
}

/**
 * A page or a section with nothing in it yet: the kit's EmptyState as a panel of its own, with one muted line and at most one
 * quiet action.
 */
export const EMPTY_PANEL_ROWS = 6;

export function PageEmpty({ title, action, reserveRows = EMPTY_PANEL_ROWS, level = 2, size = 'regular', placeholder }: PageEmptyProps): ReactElement {
  return <EmptyState title={title} action={action} headingLevel={level} bordered size={size} reserveRows={reserveRows} placeholder={placeholder} />;
}

const BAR_WIDTHS = [
  ['45%', '70%', '55%'],
  ['38%', '62%', '48%'],
  ['50%', '66%', '40%'],
  ['42%', '58%', '52%'],
  ['35%', '72%', '44%'],
  ['48%', '60%', '50%'],
] as const;

/** Stand-ins for a grid of cards: `count` kit Cards of a title and two lines, in the grid the cards will use. */
export function SkeletonCards({ count = 3, columns = 3, dense = false }: { count?: number } & Pick<CardGridProps, 'columns' | 'dense'>): ReactElement {
  return (
    <CardGrid columns={columns} dense={dense}>
      {Array.from({ length: count }, (_, index) => {
        const [title, first, second] = BAR_WIDTHS[index % BAR_WIDTHS.length] ?? BAR_WIDTHS[0];
        return (
          <Card key={index}>
            <div className={styles.skeletonLines} aria-hidden="true">
              <p className={styles.skeletonTitle}>
                <SkeletonBar width={title} />
              </p>
              <p className={styles.skeletonLine}>
                <SkeletonBar width={first} />
              </p>
              <p className={styles.skeletonLine}>
                <SkeletonBar width={second} />
              </p>
            </div>
          </Card>
        );
      })}
    </CardGrid>
  );
}

/** Stand-ins for a list: five rows of a title and a line (the kit's skeleton row count). */
export function SkeletonRows({ count = SKELETON_ROWS }: { count?: number }): ReactElement {
  return (
    <ul className={styles.skeletonRows} role="list" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const [title, line] = BAR_WIDTHS[index % BAR_WIDTHS.length] ?? BAR_WIDTHS[0];
        return (
          <li key={index} className={styles.skeletonRow}>
            <p className={styles.skeletonTitle}>
              <SkeletonBar width={title} />
            </p>
            <p className={styles.skeletonLine}>
              <SkeletonBar width={line} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export interface PageSkeletonProps {
  /** The route's title, shown at once: the same words the loaded page's `<h1>` starts with. */
  title: string;
  /** The loaded page's purpose line, word for word. */
  purpose: string;
  width?: PageWidth;
  /** What the loaded page mostly is: a grid of cards, or a list. */
  layout?: 'cards' | 'list';
  /** With `cards`: the grid's columns, as the loaded page's. */
  columns?: CardGridProps['columns'];
}

/**
 * The standard `pendingComponent` for a route: the page's header, then a busy region of stand-ins. The router shows
 * it once a load has taken 300 ms. A page whose boxes differ from these writes its own with `<Page busy>`.
 */
export function PageSkeleton({ title, purpose, width = 'wide', layout = 'cards', columns = 3 }: PageSkeletonProps): ReactElement {
  return (
    <Page title={title} purpose={purpose} width={width} busy>
      {layout === 'cards' ? <SkeletonCards count={columns} columns={columns} /> : <SkeletonRows />}
    </Page>
  );
}
