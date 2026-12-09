// Completing a meeting: says what moves on to the next one in the series, and asks first.
import type { WsMeeting } from '@pms/contracts/api';
import { Button, Dialog, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { writeMessage } from '../../../shared/write.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { shortDate } from '../model.ts';
import { useCompleteMeeting } from '../mutations.ts';
import type { DialogProps } from './dialogProps.ts';

export function CompleteDialog({ meeting, content, isOpen, onOpenChange, onDone }: DialogProps & { content: WsMeeting['content'] }): ReactNode {
  const words = ONE_ON_ONES.completeDialog;
  const open = meeting.open ?? { talkingPoints: 0, actionItems: 0 };
  const repeats = meeting.cadence !== 'none';
  const waiting = content?.next?.state === 'scheduled' ? content.next.scheduledOn : null;
  const save = useCompleteMeeting(meeting.id, {
    onDone: (outcome) => {
      const carried = outcome.carried.talkingPoints + outcome.carried.actionItems;
      toast.success(words.completed, outcome.next === null ? {} : { description: words.completedNext(shortDate(outcome.next.scheduledOn, istToday()), carried) });
      onDone();
    },
  });
  const carrying = repeats && open.talkingPoints + open.actionItems > 0;
  const description = [words.body, repeats ? (carrying ? words.carry(open.talkingPoints, open.actionItems, waiting === null ? null : shortDate(waiting, istToday())) : words.nothingOpen) : null]
    .filter(Boolean)
    .join(' ');
  return (
    <Dialog
      variant="confirm"
      title={words.title}
      description={description}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.submitting} onPress={() => save.mutate(undefined)}>
            {words.submit}
          </Button>
        </>
      }
    >
      <WriteError message={writeMessage(save.error)} />
    </Dialog>
  );
}
