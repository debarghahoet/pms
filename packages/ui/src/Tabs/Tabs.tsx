import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Tabs as AriaTabs, Tab, TabList, TabPanel } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Menu } from '../Menu/Menu.tsx';
import { useElementWidth } from '../useElementWidth.ts';
import { useSelectionMark } from '../useSelectionMark.ts';
import styles from './Tabs.module.css';

/** One tab: its key, its words, and optionally a count and a link. */
export interface TabItem {
  id: string;
  label: string;
  /**
   * A count after the label, grouped for en-IN. `null` reserves the badge's box while the number
   * loads, so its arrival moves no tab; leave it out for a tab that never has one.
   */
  count?: number | null;
  /** Makes the tab a link, for routed sub-pages: pressing it navigates through the app's router. */
  href?: string;
}

export interface TabsProps {
  /** Names the tab list: what the tabs divide ("Goal sections"). */
  'aria-label': string;
  tabs: readonly TabItem[];
  /** The selected tab's id (controlled). Link tabs take it from the route. An id that is no tab's selects the first. */
  selectedKey?: string;
  /** The tab selected at first when uncontrolled; the first tab otherwise. */
  defaultSelectedKey?: string;
  onSelectionChange?: (key: string) => void;
  /**
   * The selected tab's content, drawn in the one panel, which the selected tab names and controls:
   * nodes (a routed page's outlet), or a function of the selected id. Required, so every tab has
   * its panel. Give the content a fixed or reserved size where it loads.
   */
  children: ReactNode | ((selectedKey: string) => ReactNode);
  className?: string;
  /** A guided tour's landmark on the tab list itself (`goals.views`), so a tour points at the tabs and not at the page under them. */
  tour?: string;
  /** The name of the menu that takes the tabs that don't fit. English by default. */
  moreLabel?: string;
}

const COUNT = new Intl.NumberFormat('en-IN');

/** The tabs that stay in the bar: all of them when they fit; otherwise as many as fit beside the "More" button, the selected one always among them. */
export function fitTabs(sizes: readonly number[], room: number, more: number, selected: number): boolean[] {
  const n = sizes.length;
  const total = sizes.reduce((a, b) => a + b, 0);
  if (room <= 0 || n === 0 || total <= room) return sizes.map(() => true);
  const keep = sizes.map(() => false);
  let used = more;
  if (selected >= 0) {
    keep[selected] = true;
    used += sizes[selected] ?? 0;
  }
  for (let i = 0; i < n; i += 1) {
    if (keep[i]) continue;
    if (used + (sizes[i] ?? 0) > room) break;
    keep[i] = true;
    used += sizes[i] ?? 0;
  }
  return keep;
}

function TabLabel({ tab }: { tab: TabItem }): ReactElement {
  return (
    <>
      <span className={styles.label}>{tab.label}</span>
      {tab.count !== undefined ? (
        <span className={styles.count} data-pending={tab.count === null || undefined}>
          {tab.count === null ? null : COUNT.format(tab.count)}
        </span>
      ) : null}
    </>
  );
}

/**
 * The page's sections as tabs in the segmented look (a grey track holding pills, the selected one white and raised, as
 * SegmentedControl draws its options), and the selected tab's panel. A fixed set chosen at build time, at most 7. Tabs that don't fit the width go into a
 * "More" menu at the end of the bar, so the bar never scrolls and the page's width never changes; the selected tab always stays
 * in the bar. Arrow keys move between tabs, and Tab goes on into the menu and the panel. Plain tabs select as focus moves; link
 * tabs select on Enter or Space, so the arrows don't load a page each. To choose how a view is shown, use SegmentedControl, and for a
 * period use PeriodPicker.
 */
export function Tabs(props: TabsProps): ReactElement {
  const { tabs, selectedKey, defaultSelectedKey, onSelectionChange, children, className, tour, moreLabel = 'More' } = props;
  const [own, setOwn] = useState<string | undefined>(defaultSelectedKey);
  // always one of the tabs, so the tab list and the panel can't disagree about which is shown
  const wanted = selectedKey ?? own;
  const selected = tabs.some((tab) => tab.id === wanted) ? wanted : tabs[0]?.id;
  const links = tabs.some((tab) => tab.href !== undefined);

  // each tab's natural width, read from a hidden copy that is always whole, so the fit is known before anything is dropped
  const [barRef, room] = useElementWidth<HTMLDivElement>(0);
  const measure = useRef<HTMLDivElement | null>(null);
  const [sizes, setSizes] = useState<{ key: string; widths: number[]; more: number; chrome: number }>({ key: '', widths: [], more: 0, chrome: 0 });
  const key = tabs.map((tab) => `${tab.id}:${tab.label}:${tab.count === undefined ? '-' : tab.count === null ? '…' : COUNT.format(tab.count)}`).join('|') + moreLabel;
  useLayoutEffect(() => {
    const box = measure.current;
    if (box === null) return;
    const all = Array.from(box.children).map((node) => node.getBoundingClientRect().width);
    // the track's spacing, from the copy that is spaced as it is: each tab carries one gap, the track's inset less one gap is its
    // chrome, and "More" sits a bar's gap from the track
    const px = (value: string): number => Number.parseFloat(value) || 0;
    const copy = getComputedStyle(box);
    const gap = px(copy.columnGap);
    const chrome = px(copy.paddingInlineStart) + px(copy.paddingInlineEnd) - gap;
    const barGap = box.parentElement === null ? 0 : px(getComputedStyle(box.parentElement).columnGap);
    const widths = all.slice(0, tabs.length).map((width) => width + gap);
    const menu = all[tabs.length];
    const more = menu === undefined ? 0 : menu + barGap;
    setSizes((was) => (was.key === key && was.more === more && was.chrome === chrome && was.widths.join() === widths.join() ? was : { key, widths, more, chrome }));
  }, [key, tabs.length]);
  const known = sizes.key === key && sizes.widths.length === tabs.length && sizes.widths.every((w) => w > 0);
  const keep = known
    ? fitTabs(sizes.widths, room - sizes.chrome, sizes.more, tabs.findIndex((tab) => tab.id === selected))
    : tabs.map(() => true);
  const hidden = tabs.filter((_, i) => keep[i] === false);

  const list = useRef<HTMLDivElement>(null);
  useSelectionMark(list, selected, `${key}|${keep.join()}`);

  const choose = (next: string): void => {
    setOwn(next);
    onSelectionChange?.(next);
  };

  return (
    <AriaTabs
      {...(selected !== undefined ? { selectedKey: selected } : {})}
      onSelectionChange={(next) => choose(String(next))}
      keyboardActivation={links ? 'manual' : 'automatic'}
      className={cx(styles.root, className)}
      data-component="tabs"
    >
      <div ref={barRef} className={cx(styles.bar)}>
        <TabList ref={list} aria-label={props['aria-label']} className={cx(styles.list)} {...(tour === undefined ? {} : { 'data-tour': tour })}>
          {tabs.filter((_, i) => keep[i] !== false).map((tab) => (
            <Tab key={tab.id} id={tab.id} {...(tab.href !== undefined ? { href: tab.href } : {})} className={cx(styles.tab)}>
              <TabLabel tab={tab} />
            </Tab>
          ))}
        </TabList>
        {hidden.length > 0 ? (
          <Menu
            label={moreLabel}
            variant="quiet"
            items={hidden.map((tab) => ({ id: tab.id, label: tab.count == null ? tab.label : `${tab.label} (${COUNT.format(tab.count)})`, ...(tab.href !== undefined ? { href: tab.href } : {}) }))}
            onAction={choose}
            className={cx(styles.more)}
          />
        ) : null}
        {/* the same tabs and the menu's button, drawn invisibly at their natural size and left out of the page's reading and layout */}
        <div ref={measure} className={styles.measure} aria-hidden="true">
          {tabs.map((tab) => (
            <span key={tab.id} className={cx(styles.tab)}>
              <TabLabel tab={tab} />
            </span>
          ))}
          <span className={cx(styles.tab)}>
            <span className={styles.label}>{moreLabel}</span>
            <Icon name="chevron" direction="down" />
          </span>
        </div>
      </div>
      {selected !== undefined ? (
        <TabPanel id={selected} className={cx(styles.panel)}>
          {typeof children === 'function' ? children(selected) : children}
        </TabPanel>
      ) : null}
    </AriaTabs>
  );
}
