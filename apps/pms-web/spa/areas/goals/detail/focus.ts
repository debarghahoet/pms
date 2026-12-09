// Where focus goes when the drawer returns from a form to the details. The button that opened the form leaves with the form's
// footer, so focus would drop to the top of the document; this puts it back on the control that opened the form, found by
// its `data-focus-key`, or on the selected tab when that control is a menu item.

/** Keys of the controls that open a form: the footer's Edit, a key result's Update, and Add key result. */
export const FOCUS_KEYS = { edit: 'edit', addKeyResult: 'kr-add', update: (id: string): string => `update:${id}` } as const;

export function focusInDrawer(key: string | null): void {
  const drawer = document.querySelector('[data-component="drawer"]');
  if (drawer === null) return;
  const opener = key === null ? null : drawer.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`);
  (opener ?? drawer.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus();
}
