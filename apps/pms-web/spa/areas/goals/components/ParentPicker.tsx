// The "Aligns to" field of the create and edit forms: a searchable list of every goal this one may be aligned to, in groups
// (the manager's goals first), each showing its owner, level and team. A ComboBox has no group headings, so a choice's
// second line names its group and the list is in group order. Clearing it means "not aligned to another goal".
import { ComboBox, type ComboBoxItem } from '@pms/ui';
import { type ReactNode, useMemo } from 'react';
import { GOALS } from '../copy.ts';
import type { ParentChoice } from '../forms/parentChoices.ts';

export const NO_PARENT = 'none';

export interface ParentPickerProps {
  choices: readonly ParentChoice[];
  /** The chosen goal's id, or `none`. */
  value: string;
  onChange: (id: string) => void;
  loading: boolean;
  errorMessage?: string | undefined;
}

export function ParentPicker({ choices, value, onChange, loading, errorMessage }: ParentPickerProps): ReactNode {
  const items = useMemo<ComboBoxItem[]>(() => [{ id: NO_PARENT, label: GOALS.form.noParent }, ...choices.map(({ id, label, description }) => ({ id, label, description }))], [choices]);
  return (
    <ComboBox
      label={GOALS.form.parent}
      description={loading ? GOALS.form.parentLoading : GOALS.form.parentHelp}
      items={items}
      selectedKey={value}
      onSelectionChange={(key) => onChange(key ?? NO_PARENT)}
      isLoading={loading}
      emptyText={GOALS.form.parentNone}
      loadingText={GOALS.form.parentLoading}
      {...(errorMessage === undefined ? {} : { errorMessage })}
    />
  );
}
