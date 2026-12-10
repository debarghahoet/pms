// One line to a cell (ui-standards, Table and rule 1.7): a table's body rows are 44 high (32 when compact), so no cell may hold a second
// line of text. Layout is not measured in happy-dom, so this reads the structure the row is made of. It checks that:
//   - the kit's one-line mode is on (the table is marked `data-truncate`: no wrapping, overflow faded at the cell's edge);
//   - each cell is a label (shown only when the rows stack below 600 px) and one content box;
//   - that box holds no line break, paragraph, list, heading or table;
//   - it holds at most one piece of visible text. A cell that says two things on one line (a name and a quiet tag, a figure and "of 20")
//     is named in `inline`, and holds at most two.
import { expect } from 'vitest';

const BLOCKS = 'br, p, ul, ol, li, h1, h2, h3, h4, h5, h6, table, pre, blockquote, hr';

export interface OneLineOptions {
  /** Headers of the columns whose cell says two things on one line (a name and a quiet tag): they may hold two pieces of text. */
  inline?: readonly string[];
}

/** The body rows that hold data: not the skeleton's, not the empty state's. */
export function dataRows(table: HTMLElement): HTMLElement[] {
  return [...table.querySelectorAll<HTMLElement>('tbody > tr')].filter((row) => !row.hasAttribute('data-loading') && !row.hasAttribute('data-empty'));
}

/** Not read by anyone looking: inside an aria-hidden part, or a visually hidden one (clipped to nothing). */
const hidden = (element: Element): boolean => element.closest('[aria-hidden="true"]') !== null || ((element as HTMLElement).style?.clip ?? '') !== '';

/** The elements of a cell that carry visible text of their own: a person's name, a chip's word, a date. */
export function textPieces(content: Element): Element[] {
  return [...content.querySelectorAll('*')].filter((element) => !hidden(element) && [...element.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? '').trim() !== ''));
}

/** Fails if any body row of the table could be taller than one line. Returns the rows it read, so a test can say there were some. */
export function expectOneLineRows(table: HTMLElement, options: OneLineOptions = {}): HTMLElement[] {
  const root = table.closest<HTMLElement>('[data-component="data-table"]');
  expect(root, 'the table is the kit\'s DataTable').not.toBeNull();
  expect(root?.hasAttribute('data-truncate'), 'one line to a cell is on').toBe(true);
  const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
  const rows = dataRows(table);
  for (const row of rows) {
    [...row.children].forEach((cell, index) => {
      const header = headers[index] ?? String(index);
      expect(cell.children, `${header}: a label and one content box`).toHaveLength(2);
      const content = cell.lastElementChild as HTMLElement;
      expect(content.querySelectorAll(BLOCKS), `${header}: no block of its own`).toHaveLength(0);
      const pieces = textPieces(content).map((piece) => piece.textContent?.trim());
      expect(pieces.length, `${header}: one line of text, not ${JSON.stringify(pieces)}`).toBeLessThanOrEqual(options.inline?.includes(header) ? 2 : 1);
    });
  }
  return rows;
}
