// A filter as a chip button: the kit's secondary button with a drawing before its words and a caret after, opening a short list
// of choices. Its words say what it filters and what is chosen ("Status: All statuses"), so the choice reads without opening it.
// Every filter in the app is this one chip, in the toolbar row under the page header.
import { type IconName, Menu } from '@pms/ui';
import type { ReactNode } from 'react';

export interface FilterChipProps {
  /** What it filters ("Status"). */
  label: string;
  /** The chosen choice's words. */
  value: string;
  icon: IconName;
  options: readonly { id: string; name: string }[];
  onChange: (id: string) => void;
}

export function FilterChip({ label, value, icon, options, onChange }: FilterChipProps): ReactNode {
  return <Menu label={`${label}: ${value}`} leadingIcon={icon} items={options.map((option) => ({ id: option.id, label: option.name }))} onAction={onChange} />;
}
