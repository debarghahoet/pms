import { type ReactElement, useId, useMemo, useRef } from 'react';
import {
  Autocomplete, Header, Menu as AriaMenu, MenuItem, MenuSection, MenuTrigger, Text, VisuallyHidden, useFilter,
} from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { SearchField } from '../SearchField/SearchField.tsx';
import { useClipped } from '../useClipped.ts';
import styles from './PeriodPicker.module.css';

/** One period of a series with no end (a quarter, a month, a year, a review cycle). */
export interface PeriodOption {
  /** Its key, as the caller stores it ("2026-Q4"). */
  key: string;
  /** Its words ("Q4 2026"). Shown in the label, in the menu and matched while typing. */
  label: string;
  /** The group it sits under in the menu (2026): periods are listed by it, newest first. */
  year: number | string;
}

export interface PeriodPickerLabels {
  previous: string;
  next: string;
  /** The first and last periods: why the arrow beside them does nothing. */
  earliest: string;
  latest: string;
  /** The shortcut at the top of the menu, which says which period it goes to: "Current (Q4 2026)". */
  current: (label: string) => string;
  search: string;
  noMatches: string;
  /** Shown in place of the label while there are no periods at all. */
  none: string;
}

const SHORTCUT = 'current:';

/** A name this long or shorter fits the trigger whole; a longer one fades at its edge and has its tooltip. */
const TOOLTIP_FROM = 14;

const LABELS: PeriodPickerLabels = {
  previous: 'Previous period',
  next: 'Next period',
  earliest: 'This is the earliest period',
  latest: 'This is the latest period',
  current: (label) => `Current (${label})`,
  search: 'Search periods',
  noMatches: 'No matches',
  none: 'No periods',
};

export interface PeriodPickerProps {
  /** Names the control: what it chooses ("Quarter"). */
  'aria-label': string;
  /** The periods, oldest first, in any number. The menu groups them by year, newest first. */
  periods: readonly PeriodOption[];
  /** The chosen period's key. A key that is no period's still shows as its own words (the caller's `label`), never an empty box. */
  value: string;
  onChange: (key: string) => void;
  /** The key of the period that is under way now: the menu's "Current" shortcut goes to it. Leave it out for none. */
  current?: string | undefined;
  /** The words of a `value` that is not among the periods, or the empty string while the periods are loading. */
  valueLabel?: string | undefined;
  /** The trigger is 192 wide whatever its label, for a series whose names have no common length (review cycles), so a skeleton's picker, with no label yet, is the loaded one's box. */
  fixedWidth?: boolean;
  labels?: PeriodPickerLabels | undefined;
  /** A guided tour's landmark on the control itself. */
  tour?: string | undefined;
  className?: string | undefined;
}

/**
 * "‹ Q4 2026 ›": the chosen period between arrows to the one before and the one after, and its label opens a menu of every period,
 * grouped by year, newest first, with a "Current" shortcut and a search that narrows by what is typed. For a series that never
 * ends, so it never lists them inline. One fixed width whatever the number of periods or the length of a name; the menu scrolls in
 * the kit's ScrollArea. The arrows disable at either end (with their reason, never silently). Arrow keys, Enter and type-ahead as a Menu.
 */
export function PeriodPicker(props: PeriodPickerProps): ReactElement {
  const { periods, value, onChange, current, valueLabel, fixedWidth = false, labels = LABELS, tour, className } = props;
  const { contains } = useFilter({ sensitivity: 'base' });
  const labelBox = useRef<HTMLSpanElement>(null);
  const earliestId = useId();
  const latestId = useId();
  const none = periods.length === 0;
  const index = periods.findIndex((period) => period.key === value);
  // no periods yet: the caller's words if it gave any (an empty string while they load, so the box stays and nothing flashes), else "No periods"
  const label = periods[index]?.label ?? valueLabel ?? (none ? labels.none : value);
  const clipped = useClipped(labelBox, label);
  const here = periods.find((period) => period.key === current);
  const groups = useMemo(() => {
    const byYear = new Map<string, PeriodOption[]>();
    for (const period of [...periods].reverse()) byYear.set(String(period.year), [...(byYear.get(String(period.year)) ?? []), period]);
    return [...byYear.entries()];
  }, [periods]);
  const atStart = none || index <= 0;
  const atEnd = none || index === -1 || index >= periods.length - 1;
  const move = (step: number): void => {
    const next = periods[index + step];
    if (next !== undefined) onChange(next.key);
  };
  return (
    <div className={cx(styles.root, className)} role="group" aria-label={props['aria-label']} data-component="period-picker" {...(tour === undefined ? {} : { 'data-tour': tour })}>
      <VisuallyHidden elementType="span" id={earliestId}>{labels.earliest}</VisuallyHidden>
      <VisuallyHidden elementType="span" id={latestId}>{labels.latest}</VisuallyHidden>
      <Button variant="secondary" size="md" shape="icon" aria-label={labels.previous} onPress={() => move(-1)} {...(atStart ? { disabledReasonId: earliestId } : {})}>
        <Icon name="chevron" direction="left" />
      </Button>
      <MenuTrigger>
        <Tooltip content={label} placement="bottom" disabled={label.length <= TOOLTIP_FROM}>
          <Button variant="secondary" size="md" className={cx(styles.trigger)} {...(fixedWidth ? { 'data-fixed': '' } : {})} aria-label={`${props['aria-label']}: ${label}`}>
            <span ref={labelBox} className={cx(styles.label)} {...(clipped ? { 'data-clipped': '' } : {})}>{label}</span>
            <Icon name="chevron" direction="down" />
          </Button>
        </Tooltip>
        <Popover placement="bottom" className={cx(styles.popover)}>
          <div className={cx(styles.panel)}>
            <Autocomplete filter={contains}>
              <div className={cx(styles.search)}>
                <SearchField label={labels.search} autoFocus />
              </div>
              <ScrollArea aria-label={props['aria-label']} className={cx(styles.scroll)}>
                <AriaMenu
                  className={cx(styles.menu)}
                  data-component="menu"
                  aria-label={props['aria-label']}
                  selectionMode="single"
                  selectedKeys={index === -1 ? [] : [value]}
                  disallowEmptySelection
                  onAction={(key) => onChange(String(key).replace(SHORTCUT, ''))}
                  renderEmptyState={() => <div className={cx(styles.empty)}>{labels.noMatches}</div>}
                >
                  {here === undefined ? null : (
                    <MenuItem id={`${SHORTCUT}${here.key}`} textValue={labels.current(here.label)} className={cx(styles.item)} data-shortcut="">
                      <Text slot="label">{labels.current(here.label)}</Text>
                    </MenuItem>
                  )}
                  {groups.map(([year, items]) => (
                    <MenuSection key={year} className={cx(styles.section)}>
                      <Header className={cx(styles.year)}>{year}</Header>
                      {items.map((period) => (
                        <MenuItem key={period.key} id={period.key} textValue={period.label} className={cx(styles.item)}>
                          <Text slot="label">{period.label}</Text>
                          <Icon name="check" className={cx(styles.tick)} />
                        </MenuItem>
                      ))}
                    </MenuSection>
                  ))}
                </AriaMenu>
              </ScrollArea>
            </Autocomplete>
          </div>
        </Popover>
      </MenuTrigger>
      <Button variant="secondary" size="md" shape="icon" aria-label={labels.next} onPress={() => move(1)} {...(atEnd ? { disabledReasonId: latestId } : {})}>
        <Icon name="chevron" direction="right" />
      </Button>
    </div>
  );
}
