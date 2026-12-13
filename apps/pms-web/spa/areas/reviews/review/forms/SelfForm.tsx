// The self review's form, one part at a time (a question, then the grade suggested), in the review page's drawer: saved as it is typed, sent
// from the last part. A draft is saved through the API without a toast; sending is the one write that ends in one, and it closes the drawer.
// A refusal from the API is said above the parts, and what was typed stays.
import type { WsReviewDetail } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { invalidFields, writeMessage } from '../../../../shared/write.ts';
import { WriteError } from '../../components/fields.tsx';
import { REVIEWS } from '../../copy.ts';
import { useReviewSaves } from '../../mutations.ts';
import { SELF_GRADE_ID, selfFieldId } from './selfChecks.ts';
import { SelfGrade, SelfQuestion } from './SelfQuestions.tsx';
import { SteppedForm } from './SteppedForm.tsx';
import { useSelfDraft } from './useSelfDraft.ts';

const S = REVIEWS.review.self;

export function SelfForm({ detail, onSent }: { detail: WsReviewDetail; onSent: () => void }): ReactNode {
  const saves = useReviewSaves(detail.id);
  const form = useSelfDraft(detail);
  const [refusal, setRefusal] = useState<string | null>(null);
  const done = (id: string): boolean => form.progress.find((item) => item.id === id)?.done === true;
  return (
    <SteppedForm
      title={S.heading}
      notice={<WriteError message={refusal} />}
      label={REVIEWS.review.steps.label}
      draft={form.draft}
      save={async (draft) => {
        const saved = await saves.saveSelf(draft, false);
        void saves.refresh(); // the page behind shows the saved text
        return saved;
      }}
      check={form.check}
      parts={[
        ...form.questions.map((question, index) => ({
          id: question.id,
          label: S.part(index + 1),
          done: done(selfFieldId(question.id)),
          fields: [selfFieldId(question.id)],
          content: (errorOf: (fieldId: string) => string | undefined) => (
            <SelfQuestion question={question} texts={form.texts} ratings={form.ratings} error={errorOf(selfFieldId(question.id))} onText={form.setText} onRating={form.setRating} />
          ),
        })),
        {
          id: SELF_GRADE_ID,
          label: S.gradePart,
          done: done(SELF_GRADE_ID),
          fields: [SELF_GRADE_ID],
          content: (errorOf: (fieldId: string) => string | undefined) => <SelfGrade scale={form.scale} grade={form.grade} error={errorOf(SELF_GRADE_ID)} onGrade={form.setGrade} />,
        },
      ]}
      send={async () => {
        try {
          await saves.saveSelf(form.draft, true);
        } catch (caught) {
          setRefusal(invalidFields(caught).length > 0 ? S.required : writeMessage(caught));
          throw caught;
        }
        setRefusal(null);
        toast.success(S.saved, { description: S.savedNext });
        await saves.refresh();
        onSent();
      }}
      submitLabel={S.submit}
      pendingLabel={S.submitting}
      hint={S.hint}
    />
  );
}
