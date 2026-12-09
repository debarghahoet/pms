// Download CSV: the table as a file, made in the browser from what is on screen. Nothing is sent anywhere, so it works as
// it is while an admin views as someone.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { INSIGHTS } from './copy.ts';

/** The byte order mark. */
const BOM = String.fromCodePoint(0xfeff);

/** One cell: quoted when it holds a separator, a quote or a line break; a cell that would run as a formula starts with an apostrophe. */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let cell = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

/** The table as a CSV: every figure of every person, in the order given, with a byte order mark so a spreadsheet reads it as UTF-8. */
export function insightsCsv(items: readonly WsInsightsPerson[]): string {
  const lines = items.map((item) =>
    [
      item.person.displayName,
      item.person.designation,
      item.person.department?.name ?? null,
      item.goals,
      item.goals - item.goalsStale,
      item.goalsOffTrack,
      item.goalsAtRisk,
      item.alignedPercent,
      item.targets,
      item.targetsBehind,
      item.targetAchievement,
      item.oneOnOnesHeld,
      item.lastOneOnOneOn,
      item.feedbackGiven,
      item.feedbackReceived,
      item.reviewStage === null ? null : INSIGHTS.reviews.stageShort[item.reviewStage],
    ]
      .map(csvCell)
      .join(','),
  );
  return `${BOM}${[INSIGHTS.csv.header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}

/** How long the file's address lives. */
const REVOKE_AFTER_MS = 4000;

/** Hands `text` to the browser as a file called `name`. */
export function saveFile(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS); // not at once: some browsers start the download after the click returns
}
