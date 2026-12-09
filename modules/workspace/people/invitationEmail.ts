// The invitation email: the first thing every employee sees of this product, so it is built with care and for email,
// not for a browser. A 600 px centred table, inline styles, a system font stack, real text, an alt text on every image, a
// hidden preheader and a button that is a link in a cell. The same words are the plain-text part, and (without the
// inviter and the footer) the text of "Copy invitation" in the people table (the app's copy.ts has them too).
//
// The pictures are PNGs in the app's own `public/email/`, served at APP_ORIGIN/email/. Their sources, which email clients
// cannot draw, are the SVGs in design/email/.
//
// Dark mode, two ways. Gmail and Outlook invert a message themselves, so every cell and every word has an explicit
// colour and the pictures carry their own opaque panels (nothing white sits on a transparent background). Apple Mail and
// others that honour `prefers-color-scheme` get the small block of dark rules in the head; it picks elements by their
// `data-tone` attribute, never by class.
const INK = '#101828';
const MUTED = '#596375';
const FOOTER = '#4B5565';
const ACCENT = '#4F46E5';
const ACCENT_TEXT = '#4338CA';
const PAGE = '#F4F5FA';
const RULE = '#E6E8F0';
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export const SIGN_IN_PATH = '/sign-in?return=%2Fhome';

/** What the message names: the organisation, when it has a name set, and the admin who invited. */
export interface InvitationWho {
  readonly orgName?: string | null | undefined;
  readonly invitedBy?: string | null | undefined;
}

export interface InvitationFacts extends InvitationWho {
  /** The app's address, with no trailing slash. */
  readonly appOrigin: string;
}

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text === '' ? null : text.slice(0, max);
};

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const workspace = (org: string | null): string => (org === null ? 'the performance workspace' : `the ${org} performance workspace`);

export const invitationTitle = (who: InvitationWho = {}): string => `You're invited to ${workspace(clean(who.orgName, 60))}`;
export const invitationSubject = invitationTitle;

/** The address the button opens, or null when the app's address is not known. */
export const signInLink = (appOrigin: string): string | null => (appOrigin === '' ? null : `${appOrigin.replace(/\/+$/, '')}${SIGN_IN_PATH}`);

/**
 * The plain-text message. With no one named it is the text people copy from the table; with the inviter it is the
 * email's text part, and a footer says why the email came.
 */
export function invitationText(appOrigin: string, who: InvitationWho = {}): string {
  const org = clean(who.orgName, 60);
  const by = clean(who.invitedBy, 120);
  const link = signInLink(appOrigin);
  const paragraphs = [
    invitationTitle({ orgName: org }),
    `${by === null ? '' : `${by} invited you to join. `}Use it for your goals, 1:1s, feedback and reviews, all in one place.`,
    link === null ? 'Sign in at the address you were given.' : `Accept invitation: ${link}`,
    'Sign in with your work Google account.',
    ...(by === null ? [] : [`You're getting this email because ${by} added you to ${workspace(org)}. You don't need to reply.`]),
  ];
  return paragraphs.join('\n\n');
}

const WHATS_INSIDE = [
  { icon: 'icon-goals.png', label: 'Goals', caption: 'Track your progress', alt: 'Goals' },
  { icon: 'icon-one-on-ones.png', label: '1:1s', caption: 'Meet with your manager', alt: '1:1s' },
  { icon: 'icon-feedback.png', label: 'Feedback', caption: 'Give it and ask for it', alt: 'Feedback' },
] as const;

const RULES = `
@media (max-width: 480px) {
  [data-tone~="title"] { font-size: 24px !important; line-height: 32px !important; }
}
@media (prefers-color-scheme: dark) {
  [data-tone="page"] { background-color: #0B1020 !important; }
  [data-tone="card"] { background-color: #151B2E !important; border-color: #2A3350 !important; }
  [data-tone="panel"] { background-color: #1B2238 !important; }
  [data-tone~="ink"] { color: #F2F4F8 !important; }
  [data-tone="muted"] { color: #AAB3C5 !important; }
  [data-tone="link"] { color: #A5B4FC !important; }
  [data-tone="rule"] { border-color: #2A3350 !important; }
}`;

/** The message as HTML. Every value that came from a person is escaped. */
export function invitationHtml(facts: InvitationFacts): string {
  const org = clean(facts.orgName, 60);
  const by = clean(facts.invitedBy, 120);
  const origin = facts.appOrigin.replace(/\/+$/, '');
  const link = signInLink(origin);
  const image = (name: string): string => `${origin}/email/${name}`;
  const title = escapeHtml(invitationTitle({ orgName: org }));
  const preheader = `${by === null ? 'You were invited.' : `${escapeHtml(by)} invited you.`} Sign in with your work Google account to start.`;
  const font = `font-family:${FONT};`;
  const href = escapeHtml(link ?? origin);

  const inside = WHATS_INSIDE.map(
    (item) => `
              <td width="33%" valign="top" align="center" style="padding:0 4px;">
                <img src="${image(item.icon)}" width="48" height="48" alt="${item.alt}" style="display:block;margin:0 auto 8px;border:0;outline:none;width:48px;height:48px;border-radius:24px;">
                <div data-tone="ink" style="${font}font-size:14px;line-height:20px;font-weight:600;color:${INK};">${item.label}</div>
                <div data-tone="muted" style="${font}font-size:13px;line-height:18px;color:${MUTED};">${item.caption}</div>
              </td>`,
  ).join('');

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${title}</title>
<style>${RULES}
</style>
</head>
<body data-tone="page" bgcolor="${PAGE}" style="margin:0;padding:0;width:100%;background-color:${PAGE};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${preheader}${'&zwnj;&nbsp;'.repeat(40)}</div>
<table role="presentation" data-tone="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="width:100%;background-color:${PAGE};">
  <tr>
    <td align="center" style="padding:24px 12px 32px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
        <tr>
          <td style="padding:0 8px 16px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="32" height="32" align="center" valign="middle" bgcolor="${ACCENT}" style="width:32px;height:32px;background-color:${ACCENT};border-radius:8px;${font}font-size:12px;line-height:32px;font-weight:700;letter-spacing:0.5px;color:#FFFFFF;">PMS</td>
                <td data-tone="ink" style="padding-left:10px;${font}font-size:16px;line-height:32px;font-weight:600;color:${INK};">Performance</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td>
            <table role="presentation" data-tone="card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;background-color:#FFFFFF;border:1px solid ${RULE};border-radius:16px;">
              <tr>
                <td style="padding:24px 24px 0;">
                  <img src="${image('hero.png')}" width="552" height="240" alt="A progress ring with a tick, a conversation bubble and two goal cards" style="display:block;width:100%;max-width:552px;height:auto;border:0;outline:none;border-radius:20px;">
                </td>
              </tr>
              <tr>
                <td style="padding:28px 32px 0;">
                  <h1 data-tone="title ink" style="margin:0;${font}font-size:26px;line-height:34px;font-weight:700;color:${INK};">${title}</h1>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 32px 0;">
                  <p data-tone="ink" style="margin:0;${font}font-size:16px;line-height:26px;color:${INK};">${by === null ? '' : `${escapeHtml(by)} invited you to join. `}Use it for your goals, 1:1s, feedback and reviews, all in one place.</p>
                </td>
              </tr>
              <tr>
                <td align="left" style="padding:28px 32px 0;">
                  <!--[if mso]>
                  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:52px;v-text-anchor:middle;width:240px;" arcsize="20%" stroke="f" fillcolor="${ACCENT}">
                    <w:anchorlock xmlns:w="urn:schemas-microsoft-com:office:word"/>
                    <center style="color:#FFFFFF;${font}font-size:17px;font-weight:600;">Accept invitation</center>
                  </v:roundrect>
                  <![endif]-->
                  <!--[if !mso]><!-->
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                    <tr>
                      <td align="center" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:10px;">
                        <a href="${href}" target="_blank" style="display:inline-block;padding:15px 36px;${font}font-size:17px;line-height:22px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;background-color:${ACCENT};">Accept invitation</a>
                      </td>
                    </tr>
                  </table>
                  <!--<![endif]-->
                </td>
              </tr>
              <tr>
                <td style="padding:16px 32px 0;">
                  <p data-tone="muted" style="margin:0;${font}font-size:14px;line-height:22px;color:${MUTED};">Sign in with your work Google account.</p>
                </td>
              </tr>
              <tr>
                <td style="padding:28px 32px 0;">
                  <table role="presentation" data-tone="rule" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-top:1px solid ${RULE};">
                    <tr><td height="1" style="height:1px;line-height:1px;font-size:1px;">&nbsp;</td></tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding:24px 28px 32px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                    <tr>${inside}
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 16px 0;">
            <p data-tone="muted" style="margin:0 0 8px;${font}font-size:12px;line-height:18px;color:${FOOTER};">${by === null ? `You're getting this email because you were added to ${escapeHtml(workspace(org))}.` : `You're getting this email because ${escapeHtml(by)} added you to ${escapeHtml(workspace(org))}.`} You don't need to reply.</p>
            ${link === null ? '' : `<p data-tone="muted" style="margin:0;${font}font-size:12px;line-height:18px;color:${FOOTER};">If the button doesn't open, copy this link into your browser: <a data-tone="link" href="${href}" target="_blank" style="color:${ACCENT_TEXT};text-decoration:underline;word-break:break-all;">${escapeHtml(link)}</a></p>`}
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

export interface InvitationEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** Subject, plain text and HTML of the invitation, from the same facts. */
export function invitationEmail(facts: InvitationFacts): InvitationEmail {
  return { subject: invitationSubject(facts), text: invitationText(facts.appOrigin, facts), html: invitationHtml(facts) };
}
