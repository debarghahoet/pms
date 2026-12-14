// One default question in a dialog: its words, how it is answered and whether it must be. Used to add a question and to edit one.
import type { WsQuestion } from '@pms/contracts/api';
import { Button, Checkbox, Dialog, Select, SelectItem, TextField } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useOverlayTarget } from '../../../shared/useOverlayTarget.ts';
import { QUESTION_MAX } from '../common/limits.ts';
import { FEEDBACK } from '../copy.ts';

const KINDS = [
  { id: 'rating', name: FEEDBACK.settings.kinds.rating },
  { id: 'text', name: FEEDBACK.settings.kinds.text },
] as const;

export interface QuestionDialogProps {
  /** The question being edited, or null for a new one; undefined closes the dialog. */
  question: WsQuestion | null | undefined;
  onSave: (question: Pick<WsQuestion, 'text' | 'kind' | 'required'>) => void;
  onClose: () => void;
}

function Form({ question, isOpen, onSave, onClose }: { question: WsQuestion | null; isOpen: boolean; onSave: QuestionDialogProps['onSave']; onClose: () => void }): ReactNode {
  const [text, setText] = useState(question?.text ?? '');
  const [kind, setKind] = useState<WsQuestion['kind']>(question?.kind ?? 'text');
  const [required, setRequired] = useState(question?.required ?? false);
  const [checked, setChecked] = useState(false);
  const trimmed = text.trim();
  const error = !checked ? undefined : trimmed === '' ? FEEDBACK.settings.textRequired : trimmed.length > QUESTION_MAX ? FEEDBACK.settings.textTooLong : undefined;
  const submit = (): void => {
    setChecked(true);
    if (trimmed === '' || trimmed.length > QUESTION_MAX) return;
    onSave({ text: trimmed, kind, required });
  };
  return (
    <Dialog
      variant="form"
      title={question === null ? FEEDBACK.settings.add : FEEDBACK.settings.edit}
      isOpen={isOpen}
      onOpenChange={(open) => (open ? undefined : onClose())}
      actions={
        <>
          <Button slot="close">{FEEDBACK.settings.cancel}</Button>
          <Button variant="primary" onPress={submit}>
            {FEEDBACK.settings.done}
          </Button>
        </>
      }
    >
      <TextField label={FEEDBACK.settings.text} value={text} onChange={setText} isRequired autoFocus {...(error === undefined ? {} : { errorMessage: error })} />
      <Select<{ id: string; name: string }> label={FEEDBACK.settings.kind} items={KINDS} value={kind} onChange={(key) => setKind(key === 'text' ? 'text' : 'rating')}>
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Checkbox label={FEEDBACK.settings.required} isSelected={required} onChange={setRequired} />
    </Dialog>
  );
}

/** Kept mounted once opened, so it fades out as it closes; each opening starts from its own question. */
export function QuestionDialog({ question, onSave, onClose }: QuestionDialogProps): ReactNode {
  const target = useOverlayTarget(question === undefined ? null : { question });
  return target.shown === undefined ? null : <Form key={`${target.key}:${target.shown.question?.id ?? 'new'}`} question={target.shown.question} isOpen={target.open} onSave={onSave} onClose={onClose} />;
}
