// Cancelling a meeting: asks first; for a repeating one, this meeting only (the series carries on) or the series' end.
import type { WsMeetingScope } from '@pms/contracts/api';
import { Button, Dialog, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { writeMessage } from '../../../shared/write.ts';
import { useResetOnOpen } from '../components/useResetOnOpen.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { shortDate } from '../model.ts';
import { useCancelMeeting } from '../mutations.ts';
import type { DialogProps } from './dialogProps.ts';
import { ScopeChoice } from './ScopeChoice.tsx';

export function CancelDialog({ meeting, isOpen, onOpenChange, onDone }: DialogProps): ReactNode {
  const words = ONE_ON_ONES.cancelDialog;
  const repeats = meeting.cadence !== 'none';
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ scope: 'this' as WsMeetingScope }));
  const save = useCancelMeeting(meeting.id, {
    onDone: (outcome, scope) => {
      toast.success(
        words.cancelled,
        !repeats ? {} : outcome.next !== null ? { description: words.skipped(shortDate(outcome.next.scheduledOn, istToday())) } : scope === 'following' ? { description: words.ended } : {},
      );
      onDone();
    },
  });
  return (
    <Dialog
      variant="confirm"
      title={words.title}
      description={repeats ? words.bodySeries : words.body}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="danger" isPending={save.isPending} pendingLabel={words.submitting} onPress={() => save.mutate(repeats ? form.scope : 'this')}>
            {words.submit}
          </Button>
        </>
      }
    >
      {repeats ? (
        <ScopeChoice value={form.scope} onChange={(scope) => setForm({ scope })} labels={{ group: ONE_ON_ONES.reschedule.scope, thisOnly: words.thisOnly, following: words.following }} />
      ) : null}
      <WriteError message={writeMessage(save.error)} />
    </Dialog>
  );
}
