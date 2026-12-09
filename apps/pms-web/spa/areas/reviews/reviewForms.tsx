// The review page's forms: the self review and the manager's assessment, each in FormShell (long writing gets a page of
// its own, saved as it is typed), and the short acknowledgement. A draft is saved through the API without a toast; sending
// is the one write that ends in one. A refusal from the API is said above the form, and what was typed stays.
import { WS_REVIEW_LIMITS, WS_REVIEWS_ENDPOINTS, type WsAnswer, type WsReviewDetail, type WsReviewPotential } from '@pms/contracts/api';
import { Button, Card, Checkbox, FormShell, InlineMessage, Radio, RadioGroup, TextArea, toast } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useMemo, useState } from 'react';
import { newIdempotencyKey } from '../../apiClient.ts';
import { formatTime } from '../../format.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { ProgressStrip } from '../_kit/parts.tsx';
import { REVIEWS } from './copy.ts';
import styles from './reviews.module.css';

const S = REVIEWS.review.self;
const M = REVIEWS.review.manager;
const POTENTIALS: readonly WsReviewPotential[] = ['low', 'medium', 'high'];
const ANSWER_MAX = 4000;

const length = (text: string): number => [...text].length;
const count = (text: string, max: number): string => `${new Intl.NumberFormat('en-IN').format(length(text))} of ${new Intl.NumberFormat('en-IN').format(max)} characters`;
const error = (message: string | undefined): { errorMessage?: string } => (message === undefined ? {} : { errorMessage: message });


function useSend() {
  const { api, queryClient } = useWorkspace();
  const router = useRouter();
  return { api, done: async (): Promise<void> => { await queryClient.invalidateQueries({ queryKey: ['reviews'] }); await router.invalidate(); } };
}

// --- the self review ------------------------------------------------------------------------------------------------------

interface SelfDraft {
  readonly answers: WsAnswer[];
  readonly suggestedGrade: string | null;
}

export function SelfForm({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { api, done } = useSend();
  const questions = detail.cycle.questions;
  const scale = detail.cycle.gradeScale;
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries((detail.self?.answers ?? []).map((a) => [a.questionId, a.text ?? ''])));
  const [ratings, setRatings] = useState<Record<string, number | null>>(() => Object.fromEntries((detail.self?.answers ?? []).map((a) => [a.questionId, a.rating])));
  const [grade, setGrade] = useState<string | null>(detail.self?.suggestedGrade ?? null);
  const [errors, setErrors] = useState<readonly { fieldId: string; message: string }[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);

  const draft: SelfDraft = useMemo(
    () => ({
      answers: questions.map((q) => ({ questionId: q.id, rating: q.kind === 'rating' ? (ratings[q.id] ?? null) : null, text: q.kind === 'text' && (texts[q.id] ?? '').trim() !== '' ? (texts[q.id] ?? '') : null })),
      suggestedGrade: grade,
    }),
    [questions, texts, ratings, grade],
  );

  const send = (submit: boolean) => api.request(WS_REVIEWS_ENDPOINTS['API-283'], { params: { id: detail.id }, body: { ...draft, submit }, idempotencyKey: newIdempotencyKey() });

  const validate = () => {
    const found: { fieldId: string; message: string }[] = [];
    for (const q of questions) {
      const answer = draft.answers.find((a) => a.questionId === q.id);
      if (q.required && (q.kind === 'rating' ? answer?.rating === null : answer?.text === null)) found.push({ fieldId: `self-${q.id}`, message: S.required });
      if (length(texts[q.id] ?? '') > ANSWER_MAX) found.push({ fieldId: `self-${q.id}`, message: REVIEWS.review.tooLong('4,000') });
    }
    if (grade === null) found.push({ fieldId: 'self-grade', message: S.gradeRequired });
    setErrors(found);
    return found;
  };

  // where the person is: each question and the grade, done once answered
  const progress = [
    ...questions.map((q) => ({ id: `self-${q.id}`, label: q.text, done: q.kind === 'rating' ? (ratings[q.id] ?? null) !== null : (texts[q.id] ?? '').trim() !== '' })),
    { id: 'self-grade', label: S.suggested, done: grade !== null },
  ];
  return (
    <div className={styles.stack}>
      <ProgressStrip label={REVIEWS.review.progress.label} items={progress} progress={REVIEWS.review.progress.done} next={REVIEWS.review.progress.next} />
      {refusal ? (
        <InlineMessage variant="error" live>
          {refusal}
        </InlineMessage>
      ) : null}
      <FormShell
        variant="draft"
        draft={draft}
        onSave={async () => formatTime((await send(false)).data.at)}
        errors={errors}
        validate={validate}
        onSubmit={async () => {
          try {
            await send(true);
          } catch (caught) {
            setRefusal(invalidFields(caught).length > 0 ? S.required : writeMessage(caught));
            throw caught;
          }
          setRefusal(null);
          toast.success(S.saved, { description: S.savedNext });
          await done();
        }}
        submitLabel={S.submit}
        pendingLabel={S.submitting}
        hint={S.hint}
      >
        {questions.map((q) =>
          q.kind === 'text' ? (
            <TextArea
              key={q.id}
              id={`self-${q.id}`}
              label={q.text}
              description={`${q.required ? '' : `${S.optional}. `}${count(texts[q.id] ?? '', ANSWER_MAX)}`}
              value={texts[q.id] ?? ''}
              onChange={(value) => setTexts((current) => ({ ...current, [q.id]: value }))}
              {...error(errors.find((e) => e.fieldId === `self-${q.id}`)?.message)}
            />
          ) : (
            <RadioGroup
              key={q.id}
              id={`self-${q.id}`}
              label={q.text}
              layout="inline"
              value={ratings[q.id] === null || ratings[q.id] === undefined ? '' : String(ratings[q.id])}
              onChange={(value) => setRatings((current) => ({ ...current, [q.id]: Number(value) }))}
              {...error(errors.find((e) => e.fieldId === `self-${q.id}`)?.message)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <Radio key={n} value={String(n)}>
                  {`${n} ${REVIEWS.review.ratings[n - 1] ?? ''}`.trim()}
                </Radio>
              ))}
            </RadioGroup>
          ),
        )}
        <RadioGroup
          id="self-grade"
          label={S.suggested}
          description={S.suggestedHelp}
          layout="stacked"
          value={grade ?? ''}
          onChange={setGrade}
          {...error(errors.find((e) => e.fieldId === 'self-grade')?.message)}
        >
          {scale.map((g) => (
            <Radio key={g.key} value={g.key} description={g.description}>
              {g.label}
            </Radio>
          ))}
        </RadioGroup>
      </FormShell>
    </div>
  );
}

// --- the manager's assessment ----------------------------------------------------------------------------------------------

export function ManagerForm({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { api, done } = useSend();
  const scale = detail.cycle.gradeScale;
  const [comments, setComments] = useState(detail.assessment?.comments ?? '');
  const [grade, setGrade] = useState<string | null>(detail.proposedGrade);
  const [potential, setPotential] = useState<WsReviewPotential | null>(detail.proposedPotential);
  const [promote, setPromote] = useState(detail.promotion?.recommended ?? false);
  const [note, setNote] = useState(detail.promotion?.note ?? '');
  const [errors, setErrors] = useState<readonly { fieldId: string; message: string }[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);

  const draft = useMemo(
    () => ({ comments, proposedGrade: grade, proposedPotential: potential, promotionRecommended: promote, promotionNote: promote ? note : '' }),
    [comments, grade, potential, promote, note],
  );
  const send = (submit: boolean) => api.request(WS_REVIEWS_ENDPOINTS['API-284'], { params: { id: detail.id }, body: { ...draft, submit }, idempotencyKey: newIdempotencyKey() });

  const validate = () => {
    const found: { fieldId: string; message: string }[] = [];
    if (comments.trim() === '') found.push({ fieldId: 'mgr-comments', message: M.commentsRequired });
    else if (length(comments) > WS_REVIEW_LIMITS.comments) found.push({ fieldId: 'mgr-comments', message: REVIEWS.review.tooLong('4,000') });
    if (grade === null) found.push({ fieldId: 'mgr-grade', message: M.gradeRequired });
    if (potential === null) found.push({ fieldId: 'mgr-potential', message: M.potentialRequired });
    if (promote && note.trim() === '') found.push({ fieldId: 'mgr-note', message: M.promotionNoteRequired });
    else if (promote && length(note) > WS_REVIEW_LIMITS.note) found.push({ fieldId: 'mgr-note', message: REVIEWS.review.tooLong('1,000') });
    setErrors(found);
    return found;
  };
  const at = (id: string): { errorMessage?: string } => error(errors.find((e) => e.fieldId === id)?.message);
  const progress = [
    { id: 'mgr-comments', label: M.comments, done: comments.trim() !== '' },
    { id: 'mgr-grade', label: M.grade, done: grade !== null },
    { id: 'mgr-potential', label: M.potential, done: potential !== null },
    ...(promote ? [{ id: 'mgr-note', label: M.promotionNote, done: note.trim() !== '' }] : []),
  ];

  return (
    <div className={styles.stack}>
      <ProgressStrip label={REVIEWS.review.progress.label} items={progress} progress={REVIEWS.review.progress.done} next={REVIEWS.review.progress.next} />
      {refusal ? (
        <InlineMessage variant="error" live>
          {refusal}
        </InlineMessage>
      ) : null}
      <FormShell
        variant="draft"
        draft={draft}
        onSave={async () => formatTime((await send(false)).data.at)}
        errors={errors}
        validate={validate}
        onSubmit={async () => {
          try {
            await send(true);
          } catch (caught) {
            setRefusal(writeMessage(caught) ?? null);
            throw caught;
          }
          setRefusal(null);
          toast.success(M.saved, { description: M.savedNext });
          await done();
        }}
        submitLabel={M.submit}
        pendingLabel={M.submitting}
        hint={M.hint}
      >
        <TextArea id="mgr-comments" label={M.comments} description={`${M.commentsHelp} ${count(comments, WS_REVIEW_LIMITS.comments)}`} value={comments} onChange={setComments} {...at('mgr-comments')} />
        <RadioGroup id="mgr-grade" label={M.grade} layout="stacked" value={grade ?? ''} onChange={setGrade} {...at('mgr-grade')}>
          {scale.map((g) => (
            <Radio key={g.key} value={g.key} description={g.description}>
              {g.label}
            </Radio>
          ))}
        </RadioGroup>
        <RadioGroup
          id="mgr-potential"
          label={M.potential}
          description={M.potentialHelp}
          layout="inline"
          value={potential ?? ''}
          onChange={(value) => setPotential(value === 'low' || value === 'medium' || value === 'high' ? value : null)}
          {...at('mgr-potential')}
        >
          {POTENTIALS.map((p) => (
            <Radio key={p} value={p}>
              {REVIEWS.potentialShort[p]}
            </Radio>
          ))}
        </RadioGroup>
        <Checkbox label={M.promotion} description={M.promotionHelp} isSelected={promote} onChange={setPromote} />
        <TextArea id="mgr-note" label={M.promotionNote} description={`${M.promotionNoteHelp} ${count(note, WS_REVIEW_LIMITS.note)}`} value={note} onChange={setNote} {...at('mgr-note')} />
      </FormShell>
    </div>
  );
}

// --- acknowledging the result -------------------------------------------------------------------------------------------------

export function AcknowledgeCard({ detail }: { detail: WsReviewDetail }): ReactNode {
  const viewOnly = useViewOnly();
  const [comment, setComment] = useState('');
  const A = REVIEWS.review.result.acknowledge;
  const send = useWrite(
    (client, body: { comment: string }, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-286'], { params: { id: detail.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews'], ['home']],
      onDone: () => {
        toast.success(A.done, { description: A.doneNext });
      },
    },
  );
  const message = writeMessage(send.error);
  const [tooLong, setTooLong] = useState(false);
  const submit = (): void => {
    const over = length(comment) > WS_REVIEW_LIMITS.note;
    setTooLong(over);
    if (!over) send.mutate({ comment });
  };
  return (
    <Card headingLevel={2} heading={A.heading} description={A.note}>
      <div className={styles.stack}>
        <TextArea
          label={A.comment}
          description={`${A.commentHelp} ${count(comment, WS_REVIEW_LIMITS.note)}`}
          value={comment}
          onChange={(value) => {
            setComment(value);
            setTooLong(false);
          }}
          {...error(tooLong ? REVIEWS.review.tooLong('1,000') : undefined)}
        />
        <div className={styles.buttons}>
          <Button variant="primary" isPending={send.isPending} pendingLabel={A.submitting} onPress={submit} {...viewOnlyProps(viewOnly)}>
            {A.submit}
          </Button>
        </div>
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
      </div>
    </Card>
  );
}
