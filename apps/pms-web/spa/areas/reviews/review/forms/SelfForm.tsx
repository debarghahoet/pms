// The self review's form, in FormShell: long writing gets a page of its own, saved as it is typed. A draft is saved through
// the API without a toast; sending is the one write that ends in one. A refusal from the API is said above the form, and
// what was typed stays.
import type { WsReviewDetail } from '@pms/contracts/api';
import { FormShell, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatTime } from '../../../../format.ts';
import { invalidFields, writeMessage } from '../../../../shared/write.ts';
import { ProgressStrip } from '../../../_kit/parts.tsx';
import { Stack } from '../../components/layout.tsx';
import { WriteError } from '../../components/fields.tsx';
import { REVIEWS } from '../../copy.ts';
import { useReviewSaves } from '../../mutations.ts';
import { type FieldError } from './selfChecks.ts';
import { SelfQuestions } from './SelfQuestions.tsx';
import { useSelfDraft } from './useSelfDraft.ts';

const S = REVIEWS.review.self;
const P = REVIEWS.review.progress;

export function SelfForm({ detail }: { detail: WsReviewDetail }): ReactNode {
  const saves = useReviewSaves(detail.id);
  const form = useSelfDraft(detail);
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);

  return (
    <Stack>
      <ProgressStrip label={P.label} items={form.progress} progress={P.done} next={P.next} />
      <WriteError message={refusal} />
      <FormShell
        variant="draft"
        draft={form.draft}
        onSave={async () => formatTime((await saves.saveSelf(form.draft, false)).at)}
        errors={errors}
        validate={() => {
          const found = form.check();
          setErrors(found);
          return found;
        }}
        onSubmit={async () => {
          try {
            await saves.saveSelf(form.draft, true);
          } catch (caught) {
            setRefusal(invalidFields(caught).length > 0 ? S.required : writeMessage(caught));
            throw caught;
          }
          setRefusal(null);
          toast.success(S.saved, { description: S.savedNext });
          await saves.refresh();
        }}
        submitLabel={S.submit}
        pendingLabel={S.submitting}
        hint={S.hint}
      >
        <SelfQuestions
          questions={form.questions}
          scale={form.scale}
          texts={form.texts}
          ratings={form.ratings}
          grade={form.grade}
          errorOf={(fieldId) => errors.find((error) => error.fieldId === fieldId)?.message}
          onText={form.setText}
          onRating={form.setRating}
          onGrade={form.setGrade}
        />
      </FormShell>
    </Stack>
  );
}
