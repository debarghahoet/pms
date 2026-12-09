import { Select, SelectItem } from '@pms/ui';
import type { ReactNode } from 'react';

export interface Option<T extends string> {
  readonly id: T;
  readonly name: string;
}

export interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  description?: string;
  /** The select's own class, for a width the toolbar sets. */
  className?: string | undefined;
}

/** A choice from a short list: the kit's Select over typed options. */
export function Choice<T extends string>({ label, value, options, onChange, description, className }: ChoiceProps<T>): ReactNode {
  return (
    <Select<Option<T>>
      label={label}
      items={options}
      value={value}
      {...(description === undefined ? {} : { description })}
      {...(className === undefined ? {} : { className })}
      onChange={(key) => {
        const chosen = options.find((option) => option.id === key);
        if (chosen) onChange(chosen.id);
      }}
    >
      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
    </Select>
  );
}
