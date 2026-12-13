import { type ReactElement, useRef } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import { useSelectionMark } from '../useSelectionMark.ts';
import styles from './SegmentedControl.module.css';

/** One option of the control. Words, or an icon with the name it speaks and shows as a tooltip. */
export interface SegmentOption {
  id: string;
  /** The option's name. Shown as the words, or (with `iconOnly`) as the tooltip and the accessible name. */
  label: string;
  /** A drawing before the words, or alone with `iconOnly`. */
  icon?: IconName;
  /** Draws the icon alone; the label stays the accessible name and shows as a tooltip. */
  iconOnly?: boolean;
}

export interface SegmentedControlProps {
  /** Names the group: what it chooses ("Period", "Chart type"). */
  'aria-label': string;
  options: readonly SegmentOption[];
  /** The chosen option's id (controlled). */
  value: string;
  onChange: (id: string) => void;
  /** md (40 high) by default; sm (32 high) inside a card's header. */
  size?: 'sm' | 'md';
  /** A guided tour's landmark on the control itself. */
  tour?: string;
  className?: string;
}

/**
 * A light track holding options, the chosen one a raised white pill (the kit's one segmented look; Tabs has the same). One
 * choice always stands. Arrow keys move between options; the chosen one is named for a screen reader by the group's
 * radio semantics, and by its pill, its strong text and its raised edge for everyone else, so never by colour alone.
 */
export function SegmentedControl({ 'aria-label': label, options, value, onChange, size = 'md', tour, className }: SegmentedControlProps): ReactElement {
  const track = useRef<HTMLDivElement>(null);
  useSelectionMark(track, value, `${size}|${options.map((option) => option.label).join()}`);
  return (
    <ToggleButtonGroup
      ref={track}
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = [...keys][0];
        if (next !== undefined && String(next) !== value) onChange(String(next));
      }}
      className={cx(styles.track, className)}
      data-component="segmented-control"
      data-size={size}
      {...(tour === undefined ? {} : { 'data-tour': tour })}
    >
      {options.map((option) => {
        const button = (
          <ToggleButton key={option.id} id={option.id} {...(option.iconOnly ? { 'aria-label': option.label } : {})} className={cx(styles.segment)} data-icon-only={option.iconOnly ? '' : undefined}>
            {option.icon ? <Icon name={option.icon} size={size === 'sm' ? 'sm' : 'md'} /> : null}
            {option.iconOnly ? null : <span>{option.label}</span>}
          </ToggleButton>
        );
        return option.iconOnly ? (
          <Tooltip key={option.id} content={option.label} placement="bottom">
            {button}
          </Tooltip>
        ) : (
          button
        );
      })}
    </ToggleButtonGroup>
  );
}
