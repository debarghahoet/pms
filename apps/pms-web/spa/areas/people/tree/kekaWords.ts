// What a Keka update row says, in plain words from copy.ts, keyed by what happened (status) and what the update was about (kind). The
// server's own summary is for support and is never shown: it carries machine flags.
import type { PilotKekaEventItem, PilotKekaSyncReport } from '@pms/contracts/api';
import { formatCount } from '../../../format.ts';
import { PEOPLE } from '../copy.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';

export { KEKA_MISMATCH_WORDS };

const W = PEOPLE.tree.keka;

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** The server's reading of the update: added, updated or exited; null when it is not one the site acts on. */
function kindOf(item: PilotKekaEventItem): string | null {
  return text(item.details.kind);
}

/** The rows to list: a row that was tried again is replaced by the new row, so the first is left out. */
export function visibleEvents(items: readonly PilotKekaEventItem[]): PilotKekaEventItem[] {
  const replayed = new Set(items.map((item) => text(item.details.replayOf)).filter((id): id is string => id !== null));
  return items.filter((item) => !replayed.has(item.id));
}

/** The row's words: what it was about, then what happened. */
export function kekaWords(item: PilotKekaEventItem): string {
  if (item.details.ignored === true) return W.ignored(item.eventType);
  const kind = kindOf(item);
  const about = kind === null ? W.other : (W.kinds[kind] ?? W.other);
  const flags = Array.isArray(item.details.flags) ? item.details.flags.filter((flag): flag is string => typeof flag === 'string') : [];
  const said =
    item.status === 'applied'
      ? ((kind === null ? undefined : W.applied[kind]) ?? W.appliedOther)
      : item.status === 'skipped_override'
        ? W.skipped
        : item.status === 'failed'
          ? W.notApplied
          : flags.length === 0
            ? W.review
            : [...new Set(flags.map((flag) => W.flags[flag] ?? W.review))].join(' ');
  return `${about}: ${said}`;
}

/** A check's mismatches, one line a kind: how many people, then what it means. */
export function matchingLines(report: Pick<PilotKekaSyncReport, 'matching'>): string[] {
  return (report.matching ?? []).map(({ kind, count }) => `${count === 1 ? '1 person' : `${formatCount(count)} people`}: ${KEKA_MISMATCH_WORDS[kind]}`);
}
