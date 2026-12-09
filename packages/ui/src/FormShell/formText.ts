// "Copy text" (UX-33): a form's fields read from the page as plain text. Plain code, no React.

const FIELDS = ['text-field', 'text-area', 'date-input', 'radio-group', 'select'].map((c) => `[data-component="${c}"]`).join(', ');

/** The text of the elements an `aria-labelledby` names, leaving out any inside `except`. */
function labelledBy(el: Element | null | undefined, except?: Element): string {
  const ids = el?.getAttribute('aria-labelledby')?.split(' ').filter(Boolean) ?? [];
  return ids
    .map((id) => el?.ownerDocument.getElementById(id))
    .filter((node): node is HTMLElement => node !== null && node !== undefined && !except?.contains(node))
    .map((node) => node.textContent?.trim() ?? '')
    .join(' ');
}

/** A kit field's label and value, read from the page: what the person sees. */
function readField(root: HTMLElement): [label: string, value: string] | null {
  const kind = root.dataset['component'];
  if (kind === 'radio-group') {
    const group = root.querySelector('[role="radiogroup"]');
    const chosen = group?.querySelector<HTMLInputElement>('input:checked');
    const words = chosen ? labelledBy(chosen) || (chosen.labels?.[0]?.textContent?.trim() ?? '') : '';
    return [labelledBy(group), words];
  }
  if (kind === 'select') {
    const trigger = root.querySelector('button');
    if (!trigger) return null;
    const value = trigger.querySelector('[data-placeholder]') ? '' : (trigger.textContent?.trim() ?? '');
    return [labelledBy(trigger, trigger), value];
  }
  const control = root.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  return control ? [control.labels?.[0]?.textContent?.trim() ?? '', control.value] : null;
}

/**
 * "Copy text" (UX-33): each field's label, then its value, in the form's order, a blank line between fields
 * *(the format is 12's proposal)*. A RadioGroup gives its chosen option's words; an empty field gives an empty line.
 */
export function formText(form: HTMLFormElement): string {
  return [...form.querySelectorAll<HTMLElement>(FIELDS)]
    .map(readField)
    .filter((entry): entry is [string, string] => entry !== null && entry[0] !== '')
    .map(([label, value]) => `${label}\n${value}`)
    .join('\n\n');
}
