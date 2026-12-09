// The reason dialog for "View as" (API-347): asks why, starts the view-only look and loads the app again at Home.
// It is mounted only once a button has been pressed, so a list of people carries one closed dialog at most per row
// pressed, not one per row.
import { WS_VIEW_AS_MINUTES, WS_VIEW_AS_REASON_MAX, WS_VIEW_AS_REASON_MIN } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, TextArea } from '@pms/ui';
import { useMutation } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';
import { ApiError, type ApiClient } from '../../apiClient.ts';
import { VIEW_AS } from './copy.ts';
import { startViewing } from './requests.ts';

export interface ViewAsDialogProps {
  api: ApiClient;
  /** Who to view as: the id and the name the dialog and the bar use. */
  person: { readonly id: string; readonly displayName: string };
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

function reasonError(reason: string): string | undefined {
  const length = reason.trim().length;
  if (length < WS_VIEW_AS_REASON_MIN) return VIEW_AS.dialog.reasonTooShort;
  if (length > WS_VIEW_AS_REASON_MAX) return VIEW_AS.dialog.reasonTooLong;
  return undefined;
}

export function ViewAsDialog({ api, person, isOpen, onOpenChange }: ViewAsDialogProps): ReactElement {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const start = useMutation<void, Error, string>({ mutationFn: (text) => startViewing(api, person.id, text) });

  const error = touched ? reasonError(reason) : undefined;
  const submit = (): void => {
    setTouched(true);
    if (reasonError(reason) === undefined) start.mutate(reason);
  };
  // an API refusal with a sentence of its own is not ours to show: the person is no longer viewable, or the role is gone
  const refused = start.error instanceof ApiError && start.error.kind === 'rejected';
  return (
    <Dialog
      variant="form"
      title={VIEW_AS.dialog.title(person.displayName)}
      description={VIEW_AS.dialog.description(WS_VIEW_AS_MINUTES)}
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (start.isPending) return;
        onOpenChange(next);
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
  );
}
