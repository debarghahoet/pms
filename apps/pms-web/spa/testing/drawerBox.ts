// The box a drawer is, as a structure: the same signature before and after its content arrives means the panel, its one scrolling body and
// its footer (the action bar with its save-status line and its buttons' row) are the same boxes, so nothing in it or behind it moves
// when the form replaces the skeleton. The layout itself is by the kit's styles (a fixed panel; the footer's row as tall as a button).
import { within } from '@testing-library/react';

export interface DrawerBox {
  size: string | undefined;
  /** Heading levels in the header, in order. */
  header: number[];
  scrollAreas: number;
  footer: { bar: boolean; position: string | undefined; status: boolean; buttons: number };
}

export function drawerBox(drawer: HTMLElement): DrawerBox {
  const area = drawer.querySelector<HTMLElement>('[data-component="scroll-area"]');
  const bar = drawer.querySelector<HTMLElement>('[data-component="action-bar"]');
  const group = bar ? within(bar).queryByRole('group', { name: 'Form actions' }) : null;
  return {
    size: drawer.dataset['size'],
    header: [...drawer.querySelectorAll('h1, h2, h3')].filter((heading) => !area?.contains(heading)).map((heading) => Number(heading.tagName.slice(1))),
    scrollAreas: drawer.querySelectorAll('[data-component="scroll-area"]').length,
    footer: {
      bar: group !== null,
      position: bar?.dataset['position'],
      status: bar?.querySelector('[role="status"]') != null,
      buttons: bar ? within(bar).queryAllByRole('button').filter((button) => button.dataset['hidden'] === undefined).length : 0,
    },
  };
}
