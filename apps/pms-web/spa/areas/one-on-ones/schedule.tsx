// The Schedule 1:1 dialog: who, which day, an optional time and how it repeats. It opens from the list's `schedule` key,
// so the URL opens it and Back closes it. A person chosen from the picker, or the signed-in person's manager as the default
// (defaults do the work: rule 14). A scheduled meeting opens its own page, where the agenda is written.
import { WS_MEETINGS_ENDPOINTS, type WsMeetingCadence } from '@pms/contracts/api';
import { Button, DateInput, Dialog, InlineMessage, Select, SelectItem, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../format.ts';
import { type PickedPerson, PersonPicker } from '../../shared/PersonPicker.tsx';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { ONE_ON_ONES } from './copy.ts';
import { useResetOnOpen } from './form.ts';
import { isDayFrom, meetingHref, parseTime } from './model.ts';
import styles from './one-on-ones.module.css';
import { myManagerQuery } from './queries.ts';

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

  const save = useWrite(
    (client, body: { participantId: string; scheduledOn: string; startTime: string | null; cadence: WsMeetingCadence }, idempotencyKey) =>
      client.request(WS_MEETINGS_ENDPOINTS['API-242'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['home']],
      onDone: (meeting) => {
        toast.success(ONE_ON_ONES.schedule_dialog.scheduled, { description: ONE_ON_ONES.schedule_dialog.scheduledNext });
        // the form's own history entry is replaced by the meeting: Back returns to the list, not to an open dialog
        void router.navigate({ href: meetingHref(meeting.id), replace: true });
      },
    },
  );

  const copy = ONE_ON_ONES.schedule_dialog;
  const time = parseTime(form.time);
  const serverFields = invalidFields(save.error);
  const errors = {
    person: person === null ? copy.withRequired : serverFields.includes('participantId') ? copy.withRequired : undefined,
    date: !isDayFrom(form.date, today) ? copy.dateInvalid : serverFields.includes('scheduledOn') ? copy.dateInvalid : undefined,
    time: time === null ? copy.timeInvalid : undefined,
  };
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (person === null || errors.date !== undefined || time === null) return;
    save.mutate({ participantId: person.id, scheduledOn: form.date, startTime: time === '' ? null : time, cadence: form.cadence });
  };
  const shown = (message: string | undefined): string | undefined => (form.checked ? message : undefined);
  const message = writeMessage(save.error);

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
      <div className={styles.fields}>
        <PersonPicker
          label={copy.with}
          value={person}
          onChange={(next) => setForm((current) => ({ ...current, person: next }))}
          excludeIds={[session.person.id]}
          isRequired
          autoFocus
          {...(shown(errors.person) === undefined ? {} : { errorMessage: shown(errors.person) as string })}
        />
        <div className={styles.pair}>
          <DateInput
            label={copy.date}
            value={form.date}
            onChange={(date) => setForm((current) => ({ ...current, date }))}
            min={today}
            description={copy.dateHelp}
            {...(shown(errors.date) === undefined ? {} : { errorMessage: shown(errors.date) as string })}
          />
          <TextField
            label={copy.time}
            description={copy.timeHelp}
            value={form.time}
            onChange={(next) => setForm((current) => ({ ...current, time: next }))}
            {...(shown(errors.time) === undefined ? {} : { errorMessage: shown(errors.time) as string })}
          />
        </div>
        <Select<{ id: WsMeetingCadence; name: string }>
          label={copy.repeats}
          items={CADENCES}
          value={form.cadence}
          onChange={(key) => setForm((current) => ({ ...current, cadence: CADENCES.find((option) => option.id === key)?.id ?? 'none' }))}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
      </div>
    </Dialog>
  );
}
