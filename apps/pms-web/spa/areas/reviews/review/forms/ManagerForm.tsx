// The manager's assessment form, one part at a time (the written assessment, the grade, the potential, the promotion), in FormShell:
// saved as it is typed, sent from the last part. A refusal from the API is said above the form, and what was typed stays.
import type { WsReviewDetail } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { writeMessage } from '../../../../shared/write.ts';
import { WriteError } from '../../components/fields.tsx';
import { Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { useReviewSaves } from '../../mutations.ts';
import { ManagerComments, ManagerGrade, ManagerPotential, ManagerPromotion } from './ManagerFields.tsx';
import { MANAGER_IDS } from './managerChecks.ts';
import { SteppedForm } from './SteppedForm.tsx';
import { useManagerDraft } from './useManagerDraft.ts';

const M = REVIEWS.review.manager;

export function ManagerForm({ detail }: { detail: WsReviewDetail }): ReactNode {
  const saves = useReviewSaves(detail.id);
  const form = useManagerDraft(detail);
  const [refusal, setRefusal] = useState<string | null>(null);
  const { values, set } = form;
  type ErrorOf = (fieldId: string) => string | undefined;
  return (
    <Stack>
      <WriteError message={refusal} />
      <SteppedForm
        label={REVIEWS.review.steps.label}
        draft={form.draft}
        save={(draft) => saves.saveManager(draft, false)}
        check={form.check}
        parts={[
          { id: 'comments', label: M.parts.comments, done: values.comments.trim() !== '', fields: [MANAGER_IDS.comments], content: (errorOf: ErrorOf) => <ManagerComments values={values} set={set} error={errorOf(MANAGER_IDS.comments)} /> },
          { id: 'grade', label: M.parts.grade, done: values.grade !== null, fields: [MANAGER_IDS.grade], content: (errorOf: ErrorOf) => <ManagerGrade scale={form.scale} values={values} set={set} error={errorOf(MANAGER_IDS.grade)} /> },
          { id: 'potential', label: M.parts.potential, done: values.potential !== null, fields: [MANAGER_IDS.potential], content: (errorOf: ErrorOf) => <ManagerPotential values={values} set={set} error={errorOf(MANAGER_IDS.potential)} /> },
          { id: 'promotion', label: M.parts.promotion, done: !values.promote || values.note.trim() !== '', fields: [MANAGER_IDS.note], content: (errorOf: ErrorOf) => <ManagerPromotion values={values} set={set} error={errorOf(MANAGER_IDS.note)} /> },
        ]}
        send={async () => {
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
      />
    </Stack>
  );
}
