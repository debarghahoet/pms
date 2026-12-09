// Moving a meeting to another day or time; for a repeating one, this meeting only or the rest of the series with it.
import type { WsMeetingScope } from '@pms/contracts/api';
import { Button, Dialog, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { useResetOnOpen } from '../components/useResetOnOpen.ts';
import { WhenFields } from '../components/WhenFields.tsx';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { isDayFrom, parseTime, shortDate } from '../model.ts';
import { useRescheduleMeeting } from '../mutations.ts';
import type { DialogProps } from './dialogProps.ts';
import { ScopeChoice } from './ScopeChoice.tsx';

export function RescheduleDialog({ meeting, isOpen, onOpenChange, onDone, today }: DialogProps & { today: string }): ReactNode {
  const words = ONE_ON_ONES.reschedule;
  const repeats = meeting.cadence !== 'none';
  const [form, setForm] = useResetOnOpen(isOpen, () => ({
    date: meeting.scheduledOn < today ? today : meeting.scheduledOn,
    time: meeting.startTime ?? '',
    scope: 'this' as WsMeetingScope,
    checked: false,
  }));
  const save = useRescheduleMeeting(meeting.id, {
    onDone: (outcome, body) => {
      toast.success(words.moved, outcome.next !== null && repeats && body.scope === 'this' ? { description: words.movedNext(shortDate(outcome.next.scheduledOn, istToday())) } : {});
      onDone();
    },
  });
  const time = parseTime(form.time);
  const dateError = form.checked && !isDayFrom(form.date, today) ? ONE_ON_ONES.schedule_dialog.dateInvalid : undefined;
  const timeError = form.checked && time === null ? ONE_ON_ONES.schedule_dialog.timeInvalid : undefined;
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (!isDayFrom(form.date, today) || time === null) return;
    save.mutate({ scheduledOn: form.date, startTime: time === '' ? null : time, scope: repeats ? form.scope : 'this' });
  };
  return (
    <Dialog
      variant="form"
      title={words.title}
      description={words.description}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{words.cancel}</Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.submitting} onPress={submit}>
            {words.submit}
          </Button>
        </>
      }
    >
      <div className={layout.fields}>
        <WhenFields
          dateLabel={words.date}
          date={form.date}
          time={form.time}
          min={today}
          onDateChange={(date) => setForm((current) => ({ ...current, date }))}
          onTimeChange={(next) => setForm((current) => ({ ...current, time: next }))}
          dateError={dateError}
          timeError={timeError}
        />
        {repeats ? (
          <ScopeChoice
            value={form.scope}
            onChange={(scope) => setForm((current) => ({ ...current, scope }))}
            labels={{ group: words.scope, thisOnly: words.thisOnly, thisOnlyHelp: words.thisOnlyHelp, following: words.following, followingHelp: words.followingHelp }}
          />
        ) : null}
        <WriteError message={writeMessage(save.error)} />
      </div>
    </Dialog>
  );
}
