// The two confirms of the self feedback questions drawer: going back to the company's questions (which deletes the department's own) and deleting
// one question. Neither can be undone. A refusal is said inside the dialog, where the person is looking: behind its scrim the drawer's message is not seen.
import { Button, Dialog, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import type { SfTarget } from './SfQuestionsDrawer.tsx';
import type { useSfQuestions } from './useSfQuestions.ts';

const W = PEOPLE.departments.sfq;

export function SfConfirms({ target, s }: { target: SfTarget; s: ReturnType<typeof useSfQuestions> }): ReactNode {
  return (
    <>
      <Dialog
        variant="confirm"
        title={W.confirmTitle(target.name)}
        description={W.confirmBody}
        isOpen={s.confirming}
        onOpenChange={(open) => {
          if (!open && !s.mode.isPending) s.setConfirming(false);
        }}
        isKeyboardDismissDisabled={s.mode.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {W.confirmKeep}
            </Button>
            <Button variant="danger" isPending={s.mode.isPending} pendingLabel={W.confirming} onPress={s.confirmCompany}>
              {W.confirmGo}
            </Button>
          </>
        }
      >
        {s.confirmMessage === null ? null : (
          <InlineMessage variant="error" live>
            {s.confirmMessage}
          </InlineMessage>
        )}
      </Dialog>
      <Dialog
        variant="confirm"
        title={W.removeTitle}
        description={target.id === null ? W.removeBodyCompany : W.removeBody}
        isOpen={s.removing !== null}
        onOpenChange={(open) => {
          if (!open && !s.change.isPending) s.cancelRemove();
        }}
        isKeyboardDismissDisabled={s.change.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {W.removeKeep}
            </Button>
            <Button variant="danger" isPending={s.change.isPending} pendingLabel={W.removing} onPress={s.confirmRemove}>
              {W.remove}
            </Button>
          </>
        }
      >
        {s.removeMessage === null ? null : (
          <InlineMessage variant="error" live>
            {s.removeMessage}
          </InlineMessage>
        )}
      </Dialog>
    </>
  );
}
