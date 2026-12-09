import { PEOPLE } from '../copy.ts';
import { CSV_TEMPLATE } from './csv.ts';

/** Saves the template: the header row only, so the person's file starts from the right columns. */
export function downloadTemplate(): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = PEOPLE.bulk.templateName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
