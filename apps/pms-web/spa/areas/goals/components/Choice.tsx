// A select over a short list of choices, for every choice in the goals area (quarter, status, level, department, parent,
// metric). One place for the Select's boilerplate, so each form says only what it asks.
import { Select, SelectItem } from '@pms/ui';
import type { ReactNode } from 'react';
import type { Option } from '../options.ts';

export interface ChoiceProps {
  label: string;
  options: readonly Option[];
  /** The chosen id, or null for none. */
  value: string | null;
  onChange: (id: string) => void;
  description?: string | undefined;
  /** The words under the field when its value is not acceptable; they are tied to it. */
  errorMessage?: string | undefined;
  className?: string | undefined;
}

export function Choice({ label, options, value, onChange, description, errorMessage, className }: ChoiceProps): ReactNode {
  return (
    <Select<Option>
      label={label}
      items={options}
      value={value}
      {...(description === undefined ? {} : { description })}
      {...(errorMessage === undefined ? {} : { errorMessage })}
      {...(className === undefined ? {} : { className })}
      onChange={(key) => {
        if (key !== null) onChange(String(key));
      }}
    >
      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
    </Select>
  );
}
