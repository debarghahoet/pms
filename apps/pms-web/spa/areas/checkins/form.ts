// What the check-in forms share: moving focus to a field, and reading a field's error from the last submit.
import type { FormError } from '@pms/ui';

/** Moves focus to a field by its id: a TextField's input, or a RadioGroup's first radio (WCAG 3.3.1). */
export function focusField(id: string): void {
  const node = document.getElementById(id);
  const target = node?.matches('input, textarea, select, button') ? node : node?.querySelector<HTMLElement>('input, textarea, select, button');
  target?.focus();
}

/** A field's error from the last submit, as Field's `errorMessage` (D97: inline, in the submit's frame). */
export function errorProps(errors: readonly FormError[], fieldId: string): { errorMessage?: string } {
  const found = errors.find((error) => error.fieldId === fieldId);
  return found ? { errorMessage: found.message } : {};
}
