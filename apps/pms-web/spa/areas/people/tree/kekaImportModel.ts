// What the Keka import's screen works out from the server's answers: the words of a row and of the result, and how many an import would
// bring in. Pure, so it is tested without a page.
import type { PilotKekaImportResult, PilotKekaSyncItem, PilotKekaSyncReport } from '@pms/contracts/api';
import { PEOPLE } from '../copy.ts';

const W = PEOPLE.tree.kekaImport;

/** How many people an import would add, link or update: the server says which (a flag alone doesn't). */
export const importCount = (report: Pick<PilotKekaSyncReport, 'items'>): number => report.items.filter((item) => item.writes).length;

export const hasImportWork = (report: Pick<PilotKekaSyncReport, 'items'>): boolean => importCount(report) > 0;

export interface KekaRow {
  /** Keka's id can be empty for a record that couldn't be read, so the row is keyed by its place too. */
  readonly key: string;
  readonly name: string;
  readonly change: string;
  readonly note: string;
}

const needsALook = (item: PilotKekaSyncItem): boolean => item.action === 'review' || item.action === 'skip';

function changeWords(item: PilotKekaSyncItem): string {
  const action = W.actions[item.action];
  return item.changes.length === 0 ? action : `${action}: ${item.changes.map((change) => W.changes[change]).join(' and ')}`;
}

function noteWords(item: PilotKekaSyncItem, fallback: string | undefined): string {
  if (item.flags.length === 0) return fallback ?? (needsALook(item) ? W.otherFlag : '—');
  return [...new Set(item.flags.map((flag) => W.flags[flag] ?? W.otherFlag))].join(' ');
}

/**
 * The people an import would touch or that need a person's eye, those first; the unchanged are not listed. `fallback` is the note of a row
 * with no flag: an import's list holds only what needs a look or failed, so none of it may read as "nothing to say".
 */
export function kekaRows(items: readonly PilotKekaSyncItem[], fallback?: string): KekaRow[] {
  const shown = items.filter((item) => item.action !== 'unchanged');
  return [...shown.filter(needsALook), ...shown.filter((item) => !needsALook(item))].map((item, at) => ({
    key: `${at}-${item.hrSystemId}`,
    name: item.displayName === '' ? W.noName : item.displayName,
    change: changeWords(item),
    note: noteWords(item, fallback),
  }));
}

/** "Added 84, updated 3, 2 need a look": only what happened, so a second run says nothing changed. */
export function resultLine(result: PilotKekaImportResult): string {
  const R = W.result;
  const parts = (
    [
      [result.created, R.added],
      [result.linked, R.linked],
      [result.updated, R.updated],
      [result.review, R.review],
      [result.failed, R.failed],
    ] as const
  ).flatMap(([n, words]) => (n > 0 ? [words(n)] : []));
  if (parts.length === 0) return R.nothing;
  const line = parts.join(', ');
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
}

/** Whether the ticked departments differ from the ones the pilot has. */
export function scopeChanged(ticked: readonly string[], saved: readonly string[]): boolean {
  return ticked.length !== saved.length || ticked.some((id) => !saved.includes(id));
}
