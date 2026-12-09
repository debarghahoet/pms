// The Schedule 1:1 dialog: who, which day, an optional time and how it repeats. It opens from the list's `schedule` key,
// so the URL opens it and Back closes it. A person chosen from the picker, or the signed-in person's manager as the default
// (defaults do the work: rule 14). A scheduled meeting opens its own page, where the agenda is written.
import type { WsMeetingCadence } from '@pms/contracts/api';
import { Button, Dialog, Select, SelectItem, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../../format.ts';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import formStyles from '../components/components.module.css';
import { useResetOnOpen } from '../components/useResetOnOpen.ts';
import { WhenFields } from '../components/WhenFields.tsx';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { isDayFrom, meetingHref, parseTime } from '../model.ts';
import { useScheduleMeeting } from '../mutations.ts';
import { myManagerQuery } from '../queries.ts';

const CADENCES: readonly { id: WsMeetingCadence; name: string }[] = [
  { id: 'none', name: ONE_ON_ONES.cadence.none },
  { id: 'weekly', name: ONE_ON_ONES.cadence.weekly },
  { id: 'fortnightly', name: ONE_ON_ONES.cadence.fortnightly },
  { id: 'monthly', name: ONE_ON_ONES.cadence.monthly },
];

interface Form {
  /** `undefined` until the person chooses: the manager stands in meanwhile. */
  person: PickedPerson | null | undefined;
  date: string;
  time: string;
  cadence: WsMeetingCadence;
  /** Shown from the first press of the button on. */
  checked: boolean;
}

export function ScheduleDialog({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (isOpen: boolean) => void }): ReactNode {
  const { api, session } = useWorkspace();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const [today] = useState(istToday);
  const [form, setForm] = useResetOnOpen<Form>(isOpen, () => ({ person: undefined, date: today, time: '', cadence: 'none', checked: false }));
  const manager = useQuery(myManagerQuery(api)); // already read with the page
  const defaultPerson = manager.data ? { id: manager.data.id, displayName: manager.data.displayName } : null;
  const person = form.person === undefined ? defaultPerson : form.person;

  const copy = ONE_ON_ONES.schedule_dialog;
  const save = useScheduleMeeting({
    onDone: (meeting) => {
      toast.success(copy.scheduled, { description: copy.scheduledNext });
      // the form's own history entry is replaced by the meeting: Back returns to the list, not to an open dialog
      void router.navigate({ href: meetingHref(meeting.id), replace: true });
    },
  });
  const time = parseTime(form.time);
  const serverFields = invalidFields(save.error);
  const errors = {
    person: person === null || serverFields.includes('participantId') ? copy.withRequired : undefined,
    date: !isDayFrom(form.date, today) || serverFields.includes('scheduledOn') ? copy.dateInvalid : undefined,
    time: time === null ? copy.timeInvalid : undefined,
  };
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (person === null || errors.date !== undefined || time === null) return;
    save.mutate({ participantId: person.id, scheduledOn: form.date, startTime: time === '' ? null : time, cadence: form.cadence });
  };
  const shown = (message: string | undefined): string | undefined => (form.checked ? message : undefined);
  const personError = shown(errors.person);

  return (
    <Dialog
      variant="form"
      title={copy.title}
      description={copy.description}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{copy.cancel}</Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={copy.submitting} {...viewOnlyProps(viewOnly)} onPress={submit}>
            {copy.submit}
          </Button>
        </>
      }
    >
      <div className={formStyles.fields}>
        <PersonPicker
          label={copy.with}
          description={copy.withHelp}
          value={person}
          onChange={(next) => setForm((current) => ({ ...current, person: next }))}
          excludeIds={[session.person.id]}
          isRequired
          autoFocus
          {...(personError === undefined ? {} : { errorMessage: personError })}
        />
        <WhenFields
          dateLabel={copy.date}
          date={form.date}
          time={form.time}
          min={today}
          onDateChange={(date) => setForm((current) => ({ ...current, date }))}
          onTimeChange={(next) => setForm((current) => ({ ...current, time: next }))}
          dateError={shown(errors.date)}
          timeError={shown(errors.time)}
        />
        <Select<{ id: WsMeetingCadence; name: string }>
          label={copy.repeats}
          items={CADENCES}
          value={form.cadence}
          onChange={(key) => setForm((current) => ({ ...current, cadence: CADENCES.find((option) => option.id === key)?.id ?? 'none' }))}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <WriteError message={writeMessage(save.error)} />
      </div>
    </Dialog>
  );
}
