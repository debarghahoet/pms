// The words of the admin's Email panel (P12; builder D). The Notifications page's own words are in the page's copy file.
import type { PilotEmailMode } from '@pms/contracts/api';

export const EMAIL_SETTINGS = {
  heading: 'Email',
  failed: "The email settings couldn't be loaded. Try again in a moment.",
  /** One sentence for what the site does with email; a paused site says so instead. */
  mode: {
    send: "Email is on. Reminders and requests go to people's work addresses.",
    allowlist: 'Test mode. Email goes only to the addresses on the allowed list; everyone else is held back.',
    capture: 'Email is not sent from this site. What would have gone out is kept, not sent, and counted below.',
    paused: 'Email is paused. Nothing is sent until you resume it.',
  } satisfies Record<PilotEmailMode | 'paused', string>,
  counts: { pending: 'Waiting', sent: 'Sent', failed: 'Failed', captured: 'Kept, not sent', suppressed: 'Held back' },
  /** Sending is a setting saved the moment it is chosen: a choice of two (a radio group, ui-standards), "Switching…" while it is on its way, and the reason when it is view only. */
  pause: {
    label: 'Sending',
    on: 'On',
    paused: 'Paused',
    /** The guidance line is one line in all three states (this, "Switching…" and "View only"), so choosing moves nothing; the longer reasons are the dialog's. */
    description: 'What is held back is not sent later.',
    switching: 'Switching…',
    viewOnly: 'View only',
    notSaved: "That couldn't be saved. Try again.",
  },
  confirm: {
    title: 'Pause all email?',
    body: 'Nothing will be sent while email is paused, and what would have gone out in that time is not sent later. People still see everything in their notifications.',
    keep: 'Keep sending',
    go: 'Pause email',
    going: 'Pausing…',
  },
} as const;
