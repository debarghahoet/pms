// "View as" for an admin, on a person's row or page (API-347): asks for a reason, starts a view-only look at the app
// as that person, and loads the app again at Home. Shows nothing to anyone who is not an admin, to an admin already
// viewing as someone, and for the admin's own row, so it is decided at first paint and never appears later.
import { Button, Dialog, InlineMessage, TextArea } from '@pms/ui';
import { useMutation } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';
import { WS_VIEW_AS_MINUTES, WS_VIEW_AS_REASON_MAX, WS_VIEW_AS_REASON_MIN, WS_VIEWAS_ENDPOINTS } from '@pms/contracts/api';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { useWorkspace } from '../workspace.ts';
import { VIEW_AS } from './copy.ts';
import { viewAsNavigation } from './navigation.ts';

export interface ViewAsButtonProps {
  /** Who to view as: the id and the name the dialog and the bar use. */
  person: { readonly id: string; readonly displayName: string };
  /** The button's look; a row action is `quiet`. */
  variant?: 'secondary' | 'quiet';
  /** Say only "View as" on the button (a table row, where the name is already in the row); its accessible name still has the person's. */
  compact?: boolean;
}

function reasonError(reason: string): string | undefined {
  const length = reason.trim().length;
  if (length < WS_VIEW_AS_REASON_MIN) return VIEW_AS.dialog.reasonTooShort;
  if (length > WS_VIEW_AS_REASON_MAX) return VIEW_AS.dialog.reasonTooLong;
  return undefined;
}

export function ViewAsButton({ person, variant = 'secondary', compact = false }: ViewAsButtonProps): ReactElement | null {
  const { api, session } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const start = useMutation<unknown, Error, string>({
    mutationFn: async (text) => {
      await api.request(WS_VIEWAS_ENDPOINTS['API-347'], { body: { personId: person.id, reason: text.trim() }, idempotencyKey: newIdempotencyKey() });
      // the whole app starts again: from here on every read is the viewed person's
      viewAsNavigation.go(VIEW_AS.startPath);
    },
  });

  const mayView = session.capabilities.includes('workspace.admin') && (session.viewingAs ?? null) === null && person.id !== session.person.id;
  if (!mayView) return null;

  const error = touched ? reasonError(reason) : undefined;
  const submit = (): void => {
    setTouched(true);
    if (reasonError(reason) === undefined) start.mutate(reason);
  };
  // an API refusal with a sentence of its own is not ours to show: the person is no longer viewable, or the role is gone
  const refused = start.error instanceof ApiError && start.error.kind === 'rejected';
  return (
    <>
      <Button variant={variant} size="sm" onPress={() => setOpen(true)} {...(compact ? { 'aria-label': VIEW_AS.button.open(person.displayName) } : {})}>
        {compact ? VIEW_AS.button.short : VIEW_AS.button.open(person.displayName)}
      </Button>
      <Dialog
        variant="form"
        title={VIEW_AS.dialog.title(person.displayName)}
        description={VIEW_AS.dialog.description(WS_VIEW_AS_MINUTES)}
        isOpen={open}
        onOpenChange={(next) => {
          if (start.isPending) return;
          setOpen(next);
          if (!next) {
            setReason('');
            setTouched(false);
            start.reset();
          }
        }}
        isKeyboardDismissDisabled={start.isPending}
        actions={
          <>
            <Button slot="close" variant="secondary">
              {VIEW_AS.dialog.cancel}
            </Button>
            <Button variant="primary" isPending={start.isPending} pendingLabel={VIEW_AS.dialog.starting} onPress={submit}>
              {VIEW_AS.dialog.start}
            </Button>
          </>
        }
      >
        <TextArea
          label={VIEW_AS.dialog.reason}
          description={VIEW_AS.dialog.reasonHelp}
          value={reason}
          onChange={setReason}
          onBlur={() => setTouched(true)}
          autoFocus
          isRequired
          {...(error === undefined ? {} : { errorMessage: error })}
        />
        {refused ? <InlineMessage variant="error" live>{VIEW_AS.dialog.refused}</InlineMessage> : null}
      </Dialog>
    </>
  );
}
