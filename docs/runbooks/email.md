# Invitation email

How the app sends invitations by SMTP, the secrets that switch it on, and how to check it works. Values never go in this
file, in the repository or in a chat: every name in angle brackets is a placeholder.

The app opens one connection to the mail server for each invitation. It uses the Worker's outbound sockets, so the port
must be **465** (encrypted from the first byte) or **587** (STARTTLS). Port 25 is blocked on Cloudflare Workers.

## 1. The secrets

All of them are Worker secrets, so no address, host or password is in the repository. Sending is on when the first five
are set. Without them, adding a person records the invitation as "Not sent: email isn't set up", and the admin can copy
the invitation and send it by hand.

| Secret | What it holds | Example shape |
|---|---|---|
| `SMTP_HOST` | The mail server's host name | `smtp.<provider-domain>` |
| `SMTP_PORT` | `465` or `587` | `465` |
| `SMTP_USERNAME` | The mailbox's sign-in name, usually its full address | `<mailbox>@<domain>` |
| `SMTP_PASSWORD` | The mailbox's password, or an app password | |
| `MAIL_FROM` | The sender, with a display name | `Performance <noreply@<domain>>` |
| `ORG_NAME` | Optional. The organisation's name for the email's wording | `<organisation>` |

With `ORG_NAME` set, the subject and headline read "You're invited to the `<organisation>` performance workspace".
Without it they read "You're invited to the performance workspace".

If both SMTP and the older Gmail API settings (`GMAIL_SENDER`, `GMAIL_REFRESH_TOKEN`) are set, SMTP is used.

## 2. Set them

Run each command from the repository root. Wrangler asks for the value and does not echo it. Type or paste it at the
prompt, never on the command line.

Production:

```sh
npx wrangler secret put SMTP_HOST --config apps/pms-web/wrangler.toml
npx wrangler secret put SMTP_PORT --config apps/pms-web/wrangler.toml
npx wrangler secret put SMTP_USERNAME --config apps/pms-web/wrangler.toml
npx wrangler secret put SMTP_PASSWORD --config apps/pms-web/wrangler.toml
npx wrangler secret put MAIL_FROM --config apps/pms-web/wrangler.toml
npx wrangler secret put ORG_NAME --config apps/pms-web/wrangler.toml
```

Staging: the same commands with `--env staging` added, for example:

```sh
npx wrangler secret put SMTP_HOST --config apps/pms-web/wrangler.toml --env staging
```

The first deploy's rules apply (docs/runbooks/first-deploy.md): production credentials are set from the Cloudflare
dashboard or by whoever holds the production account, and `wrangler login` on a laptop is for the staging account only.
A secret takes effect on the Worker's next request, with no deploy.

## 3. A Google Workspace mailbox

1. Use a mailbox made for this, such as a no-reply address. Sign in to it and turn on **2-Step Verification**
   (Google Account, Security). App passwords need it.
2. Create an **app password** for it (Google Account, Security, 2-Step Verification, App passwords), with any name. Google
   shows 16 letters once. Enter them without spaces as `SMTP_PASSWORD`.
3. If the App passwords page is missing, a Workspace admin has to allow it: in the Admin console, under Security,
   Authentication, check that 2-Step Verification is allowed for the mailbox's organisational unit and that app
   passwords are not blocked for it.
4. Set the secrets:
   - `SMTP_HOST` is `smtp.gmail.com`
   - `SMTP_PORT` is `465`
   - `SMTP_USERNAME` is the mailbox's full address
   - `SMTP_PASSWORD` is the app password
   - `MAIL_FROM` is `Performance <` the mailbox's address `>`
5. Google sends mail as the mailbox. A `MAIL_FROM` with a different address is rewritten to the mailbox's own unless that
   address is added as an alias, so use the mailbox's address.

Google limits a mailbox to about 2,000 messages a day, and an organisation import of a few hundred people is well inside
that. The people screen's bulk add sends the invitations one at a time, as it adds each person.

## 4. Send a test email

1. Sign in as an admin and open **People**, then the **People admin** tab.
2. Press **Send a test email**. The app sends the invitation, as people will receive it, to your own work address.
3. A message says what happened:
   - **Test email sent to you.** Check your inbox. Look at it on a phone too, and in dark mode.
   - **Email isn't set up, so nothing was sent.** One of the five secrets is missing or malformed (a port other than 465
     or 587, or a `MAIL_FROM` that is not an address). Set it and try again.
   - **The test email wasn't sent**, with the mail server's reply code in plain words:

     | Reply | What it means | What to do |
     |---|---|---|
     | 535, 534, 530, or any 5xx at sign-in | The server refused the sign-in | Check `SMTP_USERNAME` and `SMTP_PASSWORD`. For Google, use an app password. |
     | Any other 5xx | The server rejected the message | Check `MAIL_FROM` and the admin's own address. |
     | Any 4xx, at any step | The server cannot take it just now. At sign-in it is usually a limit on tries | Wait a few minutes and try again. |
     | No code, "couldn't be reached" | The host or port is wrong, or the server is down | Check `SMTP_HOST` and `SMTP_PORT`. |
     | No code, "didn't offer a secure connection" | Port 587 without STARTTLS | Use 465, or a server that offers STARTTLS. |
     | No code, "didn't answer in time" | The server went quiet, or took more than 30 seconds in all | Try again; check the host and port. |

The app shows the step and the reply code only. It never shows the server's own words, which can repeat an address, and
it never writes the password to a log.

## 5. What the email shows

The pictures in the email are served from the app's own address (`<APP_ORIGIN>/email/...`), so they show once the app is
deployed there. An email sent from a laptop or a preview address shows them only if that address is reachable by the
mail client.

To see the invitation without sending it, run `node --disable-warning=ExperimentalWarning tools/render-invitation-email.mjs`.
It writes `test-results/email/invitation.html` and `invitation.txt`.

The pictures' sources are the SVG files in `design/email/`. After changing one, draw it again at twice its size as a PNG
with a transparent background into `apps/pms-web/spa/public/email/`. The hero is 1104 by 480 pixels and under 120 KB; each
icon is 96 by 96 and under 8 KB (`apps/pms-web/spa/emailImages.test.ts` checks both).

## 6. Not proven by the tests

The tests drive the SMTP client against a scripted fake server. They show the conversation follows RFC 5321 and that
failures carry the right code, not that a given provider accepts it. The test email in step 4 is the real check, and
Gmail's own dark mode and the Outlook desktop button can only be seen in a real inbox.

## 7. The pilot's reminders and requests (pilot branch only)

The pilot site (`PRODUCT = "pilot"`, `apps/pms-web/wrangler.pilot.toml`) emails two things: a person's reminders (KPIs to rate, check-ins
to write, and their last calls) and a request for self feedback. A person's reminders for one day share one email; a request has an email
of its own. An email holds counts, the period, a deadline and a link, never a name, a KPI title, a rating or a comment. No values go in
this file: every name below is a placeholder.

**It sends with the same SMTP secrets as section 1** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM`), set with
`npx wrangler secret put <NAME> --config apps/pms-web/wrangler.pilot.toml`. The older mail API settings are not used by the pilot.
`APP_ORIGIN` (already a variable of the pilot's config) is the address the links open.

| Setting | What it does |
|---|---|
| `MAIL_SEND` | A variable, `on` to allow sending at all. Only the deploy sets it (`deploy-pilot.yml` passes `--var MAIL_SEND:on`); never put it in a wrangler file or a local secrets file. Without it every email is **captured**, whatever else is set, so the local site (which runs with `ENVIRONMENT = "staging"` from the pilot's config) never sends |
| `ENVIRONMENT` | With `MAIL_SEND` on and SMTP set: `production` sends every email; `staging` sends only to addresses on `MAIL_ALLOWLIST` (the rest are held back). Anything else: captured |
| `MAIL_ALLOWLIST` | A variable, a comma list of work addresses, for `staging`. Empty or not set means nobody is emailed |
| the five SMTP settings | Without all five, every email is **captured**: kept in the outbox as `captured` and never sent |

**Safe mode.** With no SMTP secrets, or without `MAIL_SEND` (the local site), emails are captured, so the demo shows what would go out without sending any.
Admins see the mode in words, and the outbox's counts (waiting, sent, failed, kept not sent, held back), in the Email panel at the foot of
the Notifications page.

**Pause.** The Email panel's "Pause all email" switch holds back everything: mail made while it is on is `suppressed`, and mail already
waiting is `suppressed` at its next send, not sent later. Notifications in the app are not affected.

**Before it goes.** Each email is checked again just before it is sent. A request for self feedback that has since been answered or
withdrawn, and reminders whose KPIs have since been rated or written (or whose deadline has passed), are `suppressed`, not sent; a
reminders email keeps only the reminders that are still open.

**Timing.** The scheduled run (every 15 minutes) sends what is due, requests for self feedback first, then the day's reminders, batch after
batch until nothing is due or the run's budget (5 minutes, 400 database queries, 100 connections) is used; what is left goes in the next run. A failed send is tried again after 5 minutes, then 15, 60 and 240; the
fifth failure is final (`failed`). An admin can run it now from a staging or local site (API-411), which also sends or captures.

**Checking it.** Run the reminders now, open the Email panel and read the counts. On staging, put your own address in `MAIL_ALLOWLIST`, run
it, and read the email in your inbox. The tests drive the client against a fake send, so a real inbox is the only proof of delivery.
