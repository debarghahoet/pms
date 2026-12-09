// The manager's assessment form, in FormShell: the written assessment with a proposed grade and potential, saved as it is
// typed, and sent once. A refusal from the API is said above the form, and what was typed stays.
import type { WsReviewDetail } from '@pms/contracts/api';
import { FormShell, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatTime } from '../../../../format.ts';
import { writeMessage } from '../../../../shared/write.ts';
import { ProgressStrip } from '../../../_kit/parts.tsx';
import { WriteError } from '../../components/fields.tsx';
import { Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { useReviewSaves } from '../../mutations.ts';
import { ManagerFields } from './ManagerFields.tsx';
import type { FieldError } from './selfChecks.ts';
import { useManagerDraft } from './useManagerDraft.ts';

const M = REVIEWS.review.manager;
const P = REVIEWS.review.progress;

export function ManagerForm({ detail }: { detail: WsReviewDetail }): ReactNode {
  const saves = useReviewSaves(detail.id);
  const form = useManagerDraft(detail);
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);

  return (
    <Stack>
      <ProgressStrip label={P.label} items={form.progress} progress={P.done} next={P.next} />
      <WriteError message={refusal} />
      <FormShell
        variant="draft"
        draft={form.draft}
        onSave={async () => formatTime((await saves.saveManager(form.draft, false)).at)}
        errors={errors}
        validate={() => {
          const found = form.check();
          setErrors(found);
          return found;
        }}
        onSubmit={async () => {
          try {
            await saves.saveManager(form.draft, true);
          } catch (caught) {
            setRefusal(writeMessage(caught) ?? null);
            throw caught;
          }
          setRefusal(null);
          toast.success(M.saved, { description: M.savedNext });
          await saves.refresh();
        }}
        submitLabel={M.submit}
        pendingLabel={M.submitting}
        hint={M.hint}
      >
        <ManagerFields scale={form.scale} values={form.values} set={form.set} errorOf={(fieldId) => errors.find((error) => error.fieldId === fieldId)?.message} />
      </FormShell>
    </Stack>
  );
}
