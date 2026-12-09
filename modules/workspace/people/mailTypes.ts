// The mail port's types, in a file of their own so the two senders (mail.ts and smtp.ts) can both use them.
export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  /** Plain text. */
  readonly text: string;
  /** The same message as HTML; the message goes out as plain text and HTML together when it is given. */
  readonly html?: string;
  /** The instant it is sent (the request's `now`), for the Date header. */
  readonly date?: string;
}

/** What one send came to: sent, or the step that failed and the server's reply code (null when there was none). */
export type MailResult = { readonly ok: true } | { readonly ok: false; readonly step: string; readonly code: number | null };

/** The port the people module sends invitations through. */
export interface MailSender {
  /** True when the provider accepted the message; false for any failure. Never throws and never logs an address. */
  send(message: MailMessage): Promise<boolean>;
  /** The same send, saying how it failed. A sender without it is asked through `send`, and a failure has no code. */
  deliver?(message: MailMessage): Promise<MailResult>;
}
