// The editor's three dialogs, all over the page and none over another: the discard's question, the stale draft's choice
// (a choice is needed: nothing saves until one is made) and a refusal the client's checks didn't predict.
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatTime } from '../../../format.ts';
import { RefusalDialog } from '../components/RefusalDialog.tsx';
import { DIALOGS } from '../copy.ts';
import type { Refusal } from '../refusal.ts';
import type { ServerDraft } from './useEditorDraft.ts';

export interface EditorDialogsProps {
  discarding: 'asking' | 'sending' | null;
  onDiscardingChange: (next: 'asking' | 'sending' | null) => void;
  onDiscard: () => void;
  conflict: ServerDraft | null;
  onKeep: (server: ServerDraft) => void;
  onLoad: (server: ServerDraft) => void;
  refusal: Refusal | null;
  onRefusalClose: () => void;
}

export function EditorDialogs(props: EditorDialogsProps): ReactNode {
  const { discarding, onDiscardingChange, onDiscard, conflict, onKeep, onLoad, refusal, onRefusalClose } = props;
  return (
    <>
      <Dialog
        variant="confirm"
        title={DIALOGS.discard.title}
        description={DIALOGS.discard.body}
        isOpen={discarding !== null}
        onOpenChange={(open) => {
          if (!open && discarding === 'asking') onDiscardingChange(null);
        }}
        isKeyboardDismissDisabled={discarding === 'sending'}
        actions={
          <>
            <Button slot="close" autoFocus>
              {DIALOGS.discard.keep}
            </Button>
            <Button variant="danger" isPending={discarding === 'sending'} pendingLabel={DIALOGS.discard.pending} onPress={onDiscard}>
              {DIALOGS.discard.discard}
            </Button>
          </>
        }
      />
      <Dialog
        variant="conflict"
        title={DIALOGS.conflict.title}
        description={conflict ? DIALOGS.conflict.body(formatTime(conflict.draft.savedAt)) : ''}
        isOpen={conflict !== null}
        isKeyboardDismissDisabled // a choice is needed: nothing saves until one is made
        actions={
          conflict ? (
            <>
              <Button autoFocus onPress={() => onKeep(conflict)}>
                {DIALOGS.conflict.keep}
              </Button>
              <Button variant="primary" onPress={() => onLoad(conflict)}>
                {DIALOGS.conflict.load}
              </Button>
            </>
          ) : null
        }
      />
      <RefusalDialog refusal={refusal} onClose={onRefusalClose} />
    </>
  );
}
