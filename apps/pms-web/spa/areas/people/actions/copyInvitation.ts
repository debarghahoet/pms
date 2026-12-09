import { invitationMessage } from '../copy.ts';

/**
 * Copies the invitation's words with the address of the app. The clipboard needs a secure page and a permission; where
 * it is missing or refuses, `onFallback` gets the text, to show for the person to select.
 */
export function copyInvitation({ onCopied, onFallback }: { onCopied: () => void; onFallback: (text: string) => void }): void {
  const text = invitationMessage(window.location.origin);
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (clipboard === undefined) {
    onFallback(text);
    return;
  }
  clipboard.writeText(text).then(onCopied, () => onFallback(text));
}
