import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Tabs as AriaTabs, Tab, TabList, TabPanel } from 'react-aria-components';
import { cx } from '../cx.ts';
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
}

const COUNT = new Intl.NumberFormat('en-IN');

/**
 * A tab list and the selected tab's panel. Arrow keys move between tabs, and Tab goes on into the
 * panel. Plain tabs select as focus moves; link tabs select on Enter or Space, so the arrows don't
 * load a page each. The list scrolls sideways inside its own box when the tabs don't fit, and the
 * selected tab is brought into view by scrolling that box only, never the page.
 */
export function Tabs(props: TabsProps): ReactElement {
  const { tabs, selectedKey, defaultSelectedKey, onSelectionChange, children, className, tour } = props;
  const [own, setOwn] = useState<string | undefined>(defaultSelectedKey);
  // always one of the tabs, so the tab list and the panel can't disagree about which is shown
  const wanted = selectedKey ?? own;
  const selected = tabs.some((tab) => tab.id === wanted) ? wanted : tabs[0]?.id;
  const links = tabs.some((tab) => tab.href !== undefined);

  const list = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const box = list.current;
    const tab = box?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!box || !tab) return;
    const outer = box.getBoundingClientRect();
    const inner = tab.getBoundingClientRect();
    if (inner.left < outer.left) box.scrollLeft += inner.left - outer.left;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
  }, [selected]);

  const choose = (key: string): void => {
    setOwn(key);
    onSelectionChange?.(key);
  };

  return (
    <AriaTabs
      {...(selected !== undefined ? { selectedKey: selected } : {})}
      onSelectionChange={(key) => choose(String(key))}
      keyboardActivation={links ? 'manual' : 'automatic'}
      className={cx(styles.root, className)}
      data-component="tabs"
    >
      <TabList ref={list} aria-label={props['aria-label']} className={cx(styles.list)} {...(tour === undefined ? {} : { 'data-tour': tour })}>
        {tabs.map((tab) => (
          <Tab key={tab.id} id={tab.id} {...(tab.href !== undefined ? { href: tab.href } : {})} className={cx(styles.tab)}>
            <span className={styles.label}>{tab.label}</span>
            {tab.count !== undefined ? (
              <span className={styles.count} data-pending={tab.count === null || undefined}>
                {tab.count === null ? null : COUNT.format(tab.count)}
              </span>
            ) : null}
          </Tab>
        ))}
      </TabList>
      {selected !== undefined ? (
        <TabPanel id={selected} className={cx(styles.panel)}>
          {typeof children === 'function' ? children(selected) : children}
        </TabPanel>
      ) : null}
    </AriaTabs>
  );
}
