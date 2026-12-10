import { type ReactElement, useMemo, useRef, useState } from 'react';
import { Autocomplete, Menu as AriaMenu, MenuItem, MenuTrigger, Text, useFilter } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { SearchField } from '../SearchField/SearchField.tsx';
import styles from './FilterSelect.module.css';

export interface FilterOption {
  id: string;
  /** Its words. A long one fades out at its edge in the list and the trigger, and is whole in the control's name. */
  name: string;
}

export interface FilterSelectLabels {
  /** The type-ahead field at the top of a long list: "Search departments". */
  search: string;
  /** Said in the list when the search matches nothing. */
  noMatches: string;
}

export interface FilterSelectProps {
  /** What it filters ("Department"). Drawn inside the trigger with the choice, "Department: All", and part of its name. */
  label: string;
  /** The words of the choice that filters nothing ("All"). It is always the first choice. */
  allLabel: string;
  /** The choices, in any number, in the order to show them. "All" is not one of them. */
  options: readonly FilterOption[];
  /** The chosen option's id, or undefined for "All". An id that is no option's reads as "All". */
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  /**
   * Whether the list has a type-ahead search field at the top. `auto` (default): when there are more than `FILTER_SEARCH_MIN` (8)
   * options, so a short list stays a plain list. `true` and `false` force it.
   */
  searchable?: boolean | 'auto';
  /** The search field's words and the empty search's. Needed when it can show; English defaults otherwise. */
  labels?: FilterSelectLabels;
  /** A guided tour's landmark on the trigger. */
  tour?: string;
  className?: string;
}

/** A list of more options than this gets a search field. */
export const FILTER_SEARCH_MIN = 8;

/** The room the popover keeps from the window's edges: the `space-4` its CSS width cap also leaves (100vw - 2 x 16). */
export const FILTER_EDGE = 16;

/**
 * Which edge of the trigger the popover lines up with. A trigger in the right half of the window opens its list from its right edge, growing
 * leftwards, so a list wider than the trigger never runs off the window's right edge (React Aria's own nudge would leave it hanging past the
 * trigger instead); one in the left half opens from its left edge. The window's edge still wins: the popover flips and shifts inside `FILTER_EDGE`.
 */
export function filterPlacement(trigger: { left: number; width: number }, windowWidth: number): 'bottom start' | 'bottom end' {
  return trigger.left + trigger.width / 2 > windowWidth / 2 ? 'bottom end' : 'bottom start';
}

const ALL = '__all__';
const LABELS: FilterSelectLabels = { search: 'Search', noMatches: 'No matches' };

/**
 * A filter for a toolbar: a compact select whose trigger says what it filters and what is chosen, "Department: All" (ui-standards 3.6), over a
 * list that starts with "All", ticks the current choice and scrolls in the kit's ScrollArea. One component for both kinds of set: a short list
 * is a plain list; from nine options it gets a type-ahead search at the top (`searchable`), so a set that comes from data (60 departments)
 * never needs a different control. Arrow keys move, Enter chooses, Escape closes and gives focus back to the trigger; type to search.
 * The trigger is one fixed box (a long choice fades out), and the list is a popover that pushes nothing.
 *
 * Usage: `<FilterSelect label="Department" allLabel="All" options={departments} value={department} onChange={setDepartment} labels={{ search: 'Search departments', noMatches: 'No departments match' }} />`
 */
export function FilterSelect(props: FilterSelectProps): ReactElement {
  const { label, allLabel, options, value, onChange, searchable = 'auto', labels = LABELS, tour, className } = props;
  const { contains } = useFilter({ sensitivity: 'base' });
  const chosen = options.find((option) => option.id === value);
  const words = chosen?.name ?? allLabel;
  const search = searchable === 'auto' ? options.length > FILTER_SEARCH_MIN : searchable;
  const rows = useMemo(() => [{ id: ALL, name: allLabel }, ...options], [allLabel, options]);
  const key = chosen === undefined ? ALL : chosen.id;
  const root = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<'bottom start' | 'bottom end'>('bottom start');
  /** Read as the list opens, where the trigger is then (the window may have been resized or the toolbar wrapped since). */
  const place = (open: boolean): void => {
    const box = open ? root.current?.getBoundingClientRect() : undefined;
    if (box !== undefined) setPlacement(filterPlacement(box, window.innerWidth));
  };
  const list = (
    <ScrollArea aria-label={label} className={cx(styles.scroll)} tabStop={false}>
      <AriaMenu
        className={cx(styles.menu)}
        data-component="menu"
        aria-label={label}
        selectionMode="single"
        selectedKeys={[key]}
        disallowEmptySelection
        onAction={(id) => onChange(String(id) === ALL ? undefined : String(id))}
        renderEmptyState={() => <div className={cx(styles.empty)}>{labels.noMatches}</div>}
      >
        {rows.map((row) => (
          <MenuItem key={row.id} id={row.id} textValue={row.name} className={cx(styles.item)}>
            <Text slot="label" className={cx(styles.text)} title={row.name}>
              {row.name}
            </Text>
            <Icon name="check" className={cx(styles.tick)} />
          </MenuItem>
        ))}
      </AriaMenu>
    </ScrollArea>
  );
  return (
    <div ref={root} className={cx(styles.root, className)} data-component="filter-select" {...(tour === undefined ? {} : { 'data-tour': tour })}>
      <MenuTrigger onOpenChange={place}>
        <Button variant="secondary" size="md" className={cx(styles.trigger)} aria-label={`${label}: ${words}`}>
          <span className={cx(styles.words)}>
            {label}: {words}
          </span>
          <Icon name="chevron" direction="down" />
        </Button>
        <Popover placement={placement} shouldFlip containerPadding={FILTER_EDGE} className={cx(styles.popover)}>
          <div className={cx(styles.panel)} data-searchable={search || undefined}>
            {search ? (
              <Autocomplete filter={contains}>
                <div className={cx(styles.search)}>
                  <SearchField label={labels.search} autoFocus />
                </div>
                {list}
              </Autocomplete>
            ) : (
              list
            )}
          </div>
        </Popover>
      </MenuTrigger>
    </div>
  );
}
