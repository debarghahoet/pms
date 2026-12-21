// The words and the layout of the pilot's notification emails (P12, decision 8): counts, the period and a link, never a name, a KPI title,
// a rating, a comment or a note. A message is drawn from the item's kind and its numbers alone, so nothing a person wrote can reach it.
// Two messages: the reminders of one person for one day (one email for all of them), and one email for a self feedback request.
// Plain text and the simple HTML of the invitation email (a 600 px centred table, inline styles, system fonts, real text, no pictures).
import { PILOT_NOTIFICATION_KINDS, periodLabel } from '@pms/contracts/api';
import { z } from 'zod';

/** One reminder in a day's email: the kind, how many KPIs it covers, the period or month it is about and its deadline. */
export const PilotReminderEntry = z.strictObject({
  /** The inbox item's dedupe key (ids only), so the flush can tell whether the reminder is still open; absent in entries queued before it. */
  key: z.string().min(1).max(200).optional(),
  kind: z.enum(['rating_due', 'rating_last_call', 'checkin_due', 'checkin_last_call']),
  count: z.number().int().min(0).max(100_000),
  periodId: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]|H[12]))?$/).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type PilotReminderEntry = z.infer<typeof PilotReminderEntry>;

/** What the reminders email stores as `params_json`: the IST day and each reminder in the order it was made. */
export const PilotReminderParams = z.strictObject({ date: z.string(), items: z.array(PilotReminderEntry).min(1).max(20) });
export type PilotReminderParams = z.infer<typeof PilotReminderParams>;

export interface PilotEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** "31 December 2026" from "2026-12-31". */
export function dateLabel(date: string): string {
  const [year, month, day] = date.split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1] ?? month ?? ''} ${year ?? ''}`.trim();
}

const kpis = (n: number): string => `${n} ${n === 1 ? 'KPI' : 'KPIs'}`;
const when = (entry: PilotReminderEntry): string => periodLabel(entry.periodId ?? entry.month ?? '');

/** The email's subject for one reminder, such as "You have 3 KPIs to rate for November 2026". */
function subjectOf(entry: PilotReminderEntry): string {
  const n = kpis(entry.count);
  switch (entry.kind) {
    case 'rating_due':
      return `You have ${n} to rate for ${when(entry)}`;
    case 'rating_last_call':
      return `Last call: ${n} to rate for ${when(entry)}`;
    case 'checkin_due':
      return `You have ${n} to check in on for ${when(entry)}`;
    case 'checkin_last_call':
      return `Last call: ${n} to check in on for ${when(entry)}`;
  }
}

/** One reminder as a line in the body, with its deadline. */
function lineOf(entry: PilotReminderEntry): string {
  const n = kpis(entry.count);
  const by = entry.dueOn === undefined ? '' : ` by ${dateLabel(entry.dueOn)}`;
  switch (entry.kind) {
    case 'rating_due':
      return `Rate ${n} for ${when(entry)}${by}.`;
    case 'rating_last_call':
      return `Last call: rate ${n} for ${when(entry)}${by}.`;
    case 'checkin_due':
      return `Check in on ${n} for ${when(entry)}${by}.`;
    case 'checkin_last_call':
      return `Last call: check in on ${n} for ${when(entry)}${by}.`;
  }
}

/** The screen a link opens, in words, by the SPA path the kind opens. */
const SCREEN_NAMES: Readonly<Record<string, string>> = { '/team': 'My team', '/kpis': 'My KPIs', '/self-feedback': 'Self feedback' };
const screenName = (href: string): string => SCREEN_NAMES[href] ?? 'the workspace';

const FOOTER = "You're getting this email because you use the performance workspace. You don't need to reply.";

const INK = '#101828';
const MUTED = '#596375';
const ACCENT = '#4F46E5';
const PAGE = '#F4F5FA';
const RULE = '#E6E8F0';
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

interface Layout {
  readonly title: string;
  readonly lines: readonly string[];
  /** The buttons: a label and an address (an address of '' leaves the button out). */
  readonly links: readonly { readonly label: string; readonly url: string }[];
}

function html({ title, lines, links }: Layout): string {
  const font = `font-family:${FONT};`;
  const paragraphs = lines.map((line) => `<p data-tone="ink" style="margin:0 0 8px;${font}font-size:16px;line-height:26px;color:${INK};">${escapeHtml(line)}</p>`).join('\n                  ');
  const buttons = links
    .filter((link) => link.url !== '')
    .map(
      (link) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:0 0 12px;">
                    <tr><td align="center" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:10px;"><a href="${escapeHtml(link.url)}" target="_blank" style="display:inline-block;padding:13px 28px;${font}font-size:16px;line-height:22px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;background-color:${ACCENT};">${escapeHtml(link.label)}</a></td></tr>
                  </table>`,
    )
    .join('\n                  ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
@media (prefers-color-scheme: dark) {
  [data-tone="page"] { background-color: #0B1020 !important; }
  [data-tone="card"] { background-color: #151B2E !important; border-color: #2A3350 !important; }
  [data-tone~="ink"] { color: #F2F4F8 !important; }
  [data-tone="muted"] { color: #AAB3C5 !important; }
}
</style>
</head>
<body data-tone="page" bgcolor="${PAGE}" style="margin:0;padding:0;width:100%;background-color:${PAGE};">
<table role="presentation" data-tone="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="width:100%;background-color:${PAGE};">
  <tr>
    <td align="center" style="padding:24px 12px 32px;">
      <table role="presentation" data-tone="card" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid ${RULE};border-radius:16px;">
        <tr>
          <td style="padding:28px 32px 0;">
            <h1 data-tone="ink" style="margin:0;${font}font-size:22px;line-height:30px;font-weight:700;color:${INK};">${escapeHtml(title)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 0;">
                  ${paragraphs}
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 0;">
                  ${buttons}
          </td>
        </tr>
        <tr>
          <td style="padding:12px 32px 28px;">
            <p data-tone="muted" style="margin:0;${font}font-size:12px;line-height:18px;color:${MUTED};">${escapeHtml(FOOTER)}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;
}

const origin = (appOrigin: string): string => appOrigin.replace(/\/+$/, '');
const linkTo = (appOrigin: string, href: string): string => (origin(appOrigin) === '' ? '' : `${origin(appOrigin)}${href}`);

function text(lines: readonly string[], links: Layout['links']): string {
  const shown = links.filter((link) => link.url !== '');
  const open = shown.length === 0 ? ['Sign in to the workspace to see them.'] : shown.map((link) => `${link.label}: ${link.url}`);
  return [...lines, '', ...open, '', FOOTER].join('\n');
}

/** The one email of a person's reminders for a day: every reminder as a line, one link to each screen they open. */
export function reminderEmail(entries: readonly PilotReminderEntry[], appOrigin: string): PilotEmail {
  const first = entries[0];
  const subject = entries.length === 1 && first !== undefined ? subjectOf(first) : `You have ${entries.length} reminders in the performance workspace`;
  const lines = entries.map(lineOf);
  const hrefs = [...new Set(entries.map((entry) => PILOT_NOTIFICATION_KINDS[entry.kind].href))];
  const links = hrefs.map((href) => ({ label: `Open ${screenName(href)}`, url: linkTo(appOrigin, href) }));
  return { subject, text: text(lines, links), html: html({ title: subject, lines, links }) };
}

/** The email for a self feedback request: that one was asked for, and where to answer. No name, no note. */
export function selfFeedbackEmail(appOrigin: string): PilotEmail {
  const subject = "You've been asked for self feedback";
  const lines = ["You've been asked to share your self feedback.", 'It only takes a few minutes.'];
  const links = [{ label: 'Open Self feedback', url: linkTo(appOrigin, PILOT_NOTIFICATION_KINDS.self_feedback_asked.href) }];
  return { subject, text: text(lines, links), html: html({ title: subject, lines, links }) };
}
