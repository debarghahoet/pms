// The drawer that starts a feedback request. It is tied to `?new=request`, so a link opens it and Back closes it. Its
// fields are checked before sending (a required field is the field's own error; the rules are in request.ts), and a
// refusal from the API shows beside the button, keeping what was typed.
import { WS_FEEDBACK_MAX_REVIEWERS } from '@pms/contracts/api';
import { Button, Drawer, FormSteps, InlineMessage, StepButtons, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { istToday } from '../../../format.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import type { PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { STEP_SHEET } from '../../_kit/StepBody.tsx';
import { addDaysTo } from '../common/dates.ts';
import { announceProblems } from '../common/fields.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';
import { useCreateRequest } from '../mutations.ts';
import styles from './compose.module.css';
import { RequestOptions } from './RequestOptions.tsx';
import { type AddableRelationship, type Anonymity, asked, bodyOf, type ChosenReviewer, problemsOf, type RequestErrors } from './request.ts';
import { ReviewersGroup } from './ReviewersGroup.tsx';
import { SubjectField } from './SubjectField.tsx';

const DEFAULT_DUE_DAYS = 14;

export function NewRequestDrawer(): ReactNode {
  const { session } = useWorkspace();
  const { manager } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const me: PickedPerson = { id: session.person.id, displayName: session.person.displayName };

  const [subject, setSubject] = useState<PickedPerson | null>(me); // defaults do the work: most people ask about themselves
  const [reviewers, setReviewers] = useState<ChosenReviewer[]>([]);
  const [candidate, setCandidate] = useState<PickedPerson | null>(null);
  const [relationship, setRelationship] = useState<AddableRelationship>('peer');
  const [includeSelf, setIncludeSelf] = useState(true);
  const [dueOn, setDueOn] = useState(() => addDaysTo(istToday(), DEFAULT_DUE_DAYS));
  const [anonymity, setAnonymity] = useState<Anonymity>('anonymous');
  const [errors, setErrors] = useState<RequestErrors>({});
  const [part, setPart] = useState(0);
  const clearError = (field: keyof RequestErrors): void => setErrors((prev) => ({ ...prev, [field]: undefined }));

  const draft = { subject, reviewers, candidate, relationship, includeSelf, dueOn, anonymity };
  const send = useCreateRequest((sent) => {
    toast.success(FEEDBACK.newRequest.sent(sent.reviewers.length), { description: FEEDBACK.newRequest.sentNext });
    setReviewers([]);
    setCandidate(null);
    setPart(0);
    overlay.close();
  });

  const submit = (): void => {
    const found = problemsOf(draft, istToday());
    setErrors(found);
    announceProblems([found.subject, found.reviewers, found.due]);
    // the part with the first problem opens, so the message is beside a field that is on screen
    if (found.subject !== undefined || found.reviewers !== undefined) setPart(0);
    else if (found.due !== undefined) setPart(1);
    const body = bodyOf(draft);
    if (Object.keys(found).length === 0 && body !== null) send.mutate(body);
  };

  const add = (): void => {
    if (candidate === null) {
      setErrors((prev) => ({ ...prev, pick: FEEDBACK.newRequest.pickReviewer }));
      announceProblems([FEEDBACK.newRequest.pickReviewer]);
      return;
    }
    setReviewers((list) => [...list, { person: candidate, relationship }]);
    setCandidate(null);
    clearError('reviewers');
  };

  const changeSubject = (person: PickedPerson | null): void => {
    setSubject(person);
    clearError('subject');
    if (person === null) return;
    setReviewers((list) => list.filter((chosen) => chosen.person.id !== person.id));
    // a reviewer chosen but not yet added who is now the subject would be sent as their own peer
    setCandidate((chosen) => (chosen?.id === person.id ? null : chosen));
  };

  const notAllowed = send.error instanceof ApiError && send.error.kind === 'rejected' && send.error.code === 'FORBIDDEN';
  const refused = notAllowed ? FEEDBACK.newRequest.notAllowed : writeMessage(send.error);
  const fields = invalidFields(send.error);
  const reviewerError = errors.reviewers ?? (fields.includes('reviewers') ? FEEDBACK.newRequest.refusedReviewer : undefined);
  const dueError = errors.due ?? (fields.includes('dueOn') ? FEEDBACK.newRequest.dueInvalid : undefined);

  return (
    <Drawer
      title={FEEDBACK.newRequest.title}
      size="lg"
      className={STEP_SHEET}
      isOpen={overlay.value === 'request'}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{FEEDBACK.newRequest.cancel}</Button>
          {/* Previous, Next and the send in slots that keep their place on both parts: the footer never moves */}
          <StepButtons index={part} total={2} labels={FEEDBACK.respond.steps} onChange={setPart}>
            <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={FEEDBACK.newRequest.sending} onPress={submit}>
              {FEEDBACK.newRequest.send}
            </Button>
          </StepButtons>
        </>
      }
    >
      <FormSteps
        aria-label={FEEDBACK.newRequest.stepsLabel}
        labels={FEEDBACK.respond.steps}
        current={part}
        onCurrentChange={setPart}
        steps={[
          {
            id: 'people',
            label: FEEDBACK.newRequest.partPeople,
            done: subject !== null && asked(draft).length > 0,
            content: (
              <div className={styles.form}>
                <SubjectField choosable={manager} subject={subject} me={me} error={errors.subject} onChange={changeSubject} />
                <ReviewersGroup
                  reviewers={reviewers}
                  count={asked(draft).length}
                  max={WS_FEEDBACK_MAX_REVIEWERS}
                  candidate={candidate}
                  relationship={relationship}
                  excludeIds={[...(subject ? [subject.id] : []), ...reviewers.map((chosen) => chosen.person.id)]}
                  pickError={errors.pick}
                  error={reviewerError}
                  onCandidate={(person) => {
                    setCandidate(person);
                    clearError('pick');
                  }}
                  onRelationship={setRelationship}
                  onAdd={add}
                  onRemove={(personId) => setReviewers((list) => list.filter((entry) => entry.person.id !== personId))}
                />
              </div>
            ),
          },
          {
            id: 'details',
            label: FEEDBACK.newRequest.partDetails,
            content: (
              <RequestOptions
                includeSelf={includeSelf}
                dueOn={dueOn}
                anonymity={anonymity}
                dueError={dueError}
                onIncludeSelf={setIncludeSelf}
                onDueOn={(value) => {
                  setDueOn(value);
                  clearError('due');
                }}
                onAnonymity={setAnonymity}
              />
            ),
          },
        ]}
      />
      {refused ? (
        <InlineMessage variant="error" live>
          {refused}
        </InlineMessage>
      ) : null}
    </Drawer>
  );
}
