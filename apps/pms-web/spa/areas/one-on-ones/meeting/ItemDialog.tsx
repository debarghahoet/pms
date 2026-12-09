// A new action item, or the edit of an item: its owner and due date by either person, its words by their author.
import { WS_MEETING_LIMITS, type WsMeetingItem } from '@pms/contracts/api';
import { Button, DateInput, Dialog, Select, SelectItem, TextField, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { isBusinessDate } from '../../../format.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { useResetOnOpen } from '../components/useResetOnOpen.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import type { Side } from '../model.ts';
import { useSaveItem } from '../mutations.ts';
import type { DialogProps } from './dialogProps.ts';

export function ItemDialog({ meeting, side, item, isOpen, onOpenChange, onDone }: DialogProps & { side: Side; item: WsMeetingItem | undefined }): ReactNode {
  const words = ONE_ON_ONES.items;
  const isPoint = item?.kind === 'talking_point';
  const mine = item === undefined || item.authorId === side.me;
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ text: item?.text ?? '', owner: item?.ownerId ?? side.me, due: item?.dueOn ?? '', checked: false }));
  const owners = [
    { id: side.me, name: ONE_ON_ONES.actions.you },
    ...[meeting.organizer, meeting.participant].filter((person) => person.id !== side.me).map((person) => ({ id: person.id, name: person.displayName })),
  ];
  const save = useSaveItem(meeting.id, {
    onDone: () => {
      toast.success(item === undefined ? words.actionAdded : words.saved);
      onDone();
    },
  });
  const trimmed = form.text.trim();
  const fields = invalidFields(save.error);
  const tooLong = trimmed.length > WS_MEETING_LIMITS.itemText;
  const textError = !form.checked ? undefined : trimmed === '' ? words.textRequired : tooLong ? ONE_ON_ONES.agenda.textTooLong(WS_MEETING_LIMITS.itemText) : undefined;
  const dueError = (form.due !== '' && !isBusinessDate(form.due)) || fields.includes('dueOn') ? words.dueInvalid : undefined;
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (trimmed === '' || tooLong || dueError !== undefined) return;
    save.mutate({ item, mine, text: trimmed, owner: form.owner, due: form.due });
  };
  return (
    <Dialog
      variant="form"
      title={item === undefined ? words.addAction : isPoint ? words.editPointTitle : words.editTitle}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{words.cancel}</Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.saving} onPress={submit}>
            {item === undefined ? words.addAction : isPoint ? words.savePoint : words.save}
          </Button>
        </>
      }
    >
      <div className={layout.fields}>
        {mine ? (
          <TextField
            label={isPoint ? words.editPoint : words.text}
            description={words.textHelp}
            value={form.text}
            onChange={(text) => setForm((current) => ({ ...current, text }))}
            isRequired
            autoFocus
            {...(textError === undefined ? {} : { errorMessage: textError })}
          />
        ) : (
          <p className={layout.name}>{item?.text}</p>
        )}
        {isPoint ? null : (
          <div className={layout.pair}>
            <Select<{ id: string; name: string }> label={words.owner} items={owners} value={form.owner} onChange={(key) => setForm((current) => ({ ...current, owner: String(key) }))}>
              {(option) => <SelectItem id={option.id}>{option.name}</SelectItem>}
            </Select>
            <DateInput
              label={words.due}
              value={form.due}
              onChange={(due) => setForm((current) => ({ ...current, due }))}
              description={words.dueHelp}
              {...(dueError === undefined ? {} : { errorMessage: dueError })}
            />
          </div>
        )}
        <WriteError message={writeMessage(save.error)} />
      </div>
    </Dialog>
  );
}
