// The results as a CSV file, built in the browser from the data the page already shows, for those who may read every
// response. A cell that a spreadsheet would read as a formula (it starts with =, +, - or @, or a tab or return) gets a
// leading apostrophe, so a reviewer's words can never run as one.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { FEEDBACK } from '../copy.ts';

const BOM = String.fromCodePoint(0xfeff);
const FORMULA = /^[=+\-@\t\r]/;

/** One CSV cell: formula-safe, quoted, with quotes doubled. */
export function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  const safe = FORMULA.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** The response rows, one line a reviewer, one column a question, in the request's question order. */
export function buildCsv(results: WsFeedbackResults): string {
  const { csv } = FEEDBACK.results;
  const head = [csv.reviewer, csv.relationship, csv.status, csv.submitted, csv.declineReason, ...results.questions.map((question) => question.text)];
  const lines = results.responses.map((response) => [
    response.reviewer.displayName,
    FEEDBACK.relationship[response.relationship],
    FEEDBACK.status.reviewer[response.state],
    response.submittedAt ?? '',
    response.declineReason ?? '',
    ...results.questions.map((question) => {
      const answer = response.answers.find((entry) => entry.questionId === question.id);
      return answer === undefined ? '' : (answer.rating ?? answer.text ?? '');
    }),
  ]);
  return [head, ...lines].map((line) => line.map((cell) => csvCell(cell)).join(',')).join('\r\n');
}

/** Hands the file to the browser. The byte order mark keeps names in any script readable when a spreadsheet opens it. */
export function downloadCsv(text: string, fileName: string = FEEDBACK.results.csv.file): void {
  const url = URL.createObjectURL(new Blob([BOM, text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
