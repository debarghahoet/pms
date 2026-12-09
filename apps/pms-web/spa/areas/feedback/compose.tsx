// The two drawers that start something: a new feedback request, and feedback given without being asked. Each is tied to
// the `new` key of the page's address, so a link opens it and Back closes it. Their fields are checked before sending
// (a required field is the field's own error), and a refusal from the API shows beside the button, keeping what was typed.
import { WS_FEEDBACK_ENDPOINTS, WS_FEEDBACK_MAX_REVIEWERS, WS_FEEDBACK_NOTE_MAX, type WsFeedbackCreate, type WsFeedbackGive, type WsFeedbackRelationship } from '@pms/contracts/api';
import { Avatar, Button, Checkbox, DateInput, Drawer, InlineMessage, Radio, RadioGroup, Select, SelectItem, StatusChip, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { isBusinessDate, istToday } from '../../format.ts';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { MoreOptions } from '../_kit/parts.tsx';
import { PersonPicker, type PickedPerson } from '../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { FEEDBACK } from './copy.ts';
import styles from './feedback.module.css';
import { useFeedbackRoles } from './frame.tsx';
import { addDaysTo, fieldError, PersonCell } from './parts.tsx';

/** The relationships a reviewer can be added with: "self" is the checkbox's, the subject's own answer. */
const ADDABLE: readonly { id: Exclude<WsFeedbackRelationship, 'self'>; name: string }[] = [
  { id: 'peer', name: FEEDBACK.relationship.peer },
  { id: 'manager', name: FEEDBACK.relationship.manager },
  { id: 'report', name: FEEDBACK.relationship.report },
  { id: 'other', name: FEEDBACK.relationship.other },
];

interface Chosen {
  person: PickedPerson;
  relationship: Exclude<WsFeedbackRelationship, 'self'>;
}

const DEFAULT_DUE_DAYS = 14;

export function NewRequestDrawer(): ReactNode {
  const { session } = useWorkspace();
  const { manager } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const isOpen = overlay.value === 'request';
  const me: PickedPerson = { id: session.person.id, displayName: session.person.displayName };

  const [subject, setSubject] = useState<PickedPerson | null>(me); // defaults do the work: most people ask about themselves
  const [reviewers, setReviewers] = useState<Chosen[]>([]);
  const [candidate, setCandidate] = useState<PickedPerson | null>(null);
  const [relationship, setRelationship] = useState<Chosen['relationship']>('peer');
  const [includeSelf, setIncludeSelf] = useState(true);
  const [dueOn, setDueOn] = useState(() => addDaysTo(istToday(), DEFAULT_DUE_DAYS));
  const [anonymity, setAnonymity] = useState<'anonymous' | 'named'>('anonymous');
  const [errors, setErrors] = useState<Partial<Record<'subject' | 'reviewers' | 'due' | 'pick', string | undefined>>>({});

  // a person chosen in the picker but not yet added still counts: sending adds them, so nothing typed is silently dropped
  const all: Chosen[] = candidate === null ? reviewers : [...reviewers, { person: candidate, relationship }];
  const total = all.length + (includeSelf ? 1 : 0);
  const send = useWrite(
    (api, body: WsFeedbackCreate, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-261'], { body, idempotencyKey: key }).then((answer) => answer.data),
    {
      invalidates: [['feedback'], ['home']],
      onDone: (_answer, sent) => {
        toast.success(FEEDBACK.newRequest.sent(sent.reviewers.length), { description: FEEDBACK.newRequest.sentNext });
        setReviewers([]);
        setCandidate(null);
        overlay.close();
      },
    },
  );

  const submit = (): void => {
    const found: typeof errors = {};
    if (subject === null) found.subject = FEEDBACK.newRequest.aboutRequired;
    if (total === 0) found.reviewers = FEEDBACK.newRequest.reviewersRequired;
    else if (total > WS_FEEDBACK_MAX_REVIEWERS) found.reviewers = FEEDBACK.newRequest.reviewersTooMany(WS_FEEDBACK_MAX_REVIEWERS);
    if (!isBusinessDate(dueOn) || dueOn < istToday()) found.due = FEEDBACK.newRequest.dueInvalid;
    setErrors(found);
    if (Object.keys(found).length > 0 || subject === null) return;
    send.mutate({
      subjectId: subject.id,
      reviewers: [
        ...(includeSelf ? [{ personId: subject.id, relationship: 'self' as const }] : []),
        ...all.map((chosen) => ({ personId: chosen.person.id, relationship: chosen.relationship })),
      ],
      dueOn,
      anonymity,
    });
  };

  const add = (): void => {
    if (candidate === null) {
      setErrors((prev) => ({ ...prev, pick: FEEDBACK.newRequest.pickReviewer }));
      return;
    }
    setReviewers((list) => [...list, { person: candidate, relationship }]);
    setCandidate(null);
    setErrors((prev) => ({ ...prev, reviewers: undefined }));
  };

  const notAllowed = send.error instanceof ApiError && send.error.kind === 'rejected' && send.error.code === 'FORBIDDEN';
  const refused = notAllowed ? FEEDBACK.newRequest.notAllowed : writeMessage(send.error);
  const fields = invalidFields(send.error);
  const reviewerError = errors.reviewers ?? (fields.includes('reviewers') ? FEEDBACK.newRequest.refusedReviewer : undefined);
  const dueError = errors.due ?? (fields.includes('dueOn') ? FEEDBACK.newRequest.dueInvalid : undefined);

  return (
    <Drawer
      title={FEEDBACK.newRequest.title}
      description={FEEDBACK.newRequest.description}
      size="lg"
      isOpen={isOpen}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{FEEDBACK.newRequest.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={FEEDBACK.newRequest.sending} onPress={submit}>
            {FEEDBACK.newRequest.send}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {manager ? (
          <PersonPicker
            label={FEEDBACK.newRequest.about}
            value={subject}
            onChange={(person) => {
              setSubject(person);
              setErrors((prev) => ({ ...prev, subject: undefined }));
              if (person !== null) {
                setReviewers((list) => list.filter((chosen) => chosen.person.id !== person.id));
                // a reviewer chosen but not yet added who is now the subject would be sent as their own peer
                setCandidate((chosen) => (chosen?.id === person.id ? null : chosen));
              }
            }}
            isRequired
            {...fieldError(errors.subject)}
          />
        ) : (
          // someone who manages nobody may ask only about themselves: say so instead of offering everyone
          <section className={styles.fieldGroup} aria-labelledby="feedback-about">
            <h3 className={styles.fieldTitle} id="feedback-about">
              {FEEDBACK.newRequest.about}
            </h3>
            <PersonCell person={me} />
            <p className={styles.muted}>{FEEDBACK.newRequest.aboutYouHelp}</p>
          </section>
        )}

        <section className={styles.fieldGroup} aria-labelledby="feedback-reviewers">
          <h3 className={styles.fieldTitle} id="feedback-reviewers">
            {FEEDBACK.newRequest.reviewers}
          </h3>
          <p className={styles.muted}>{FEEDBACK.newRequest.reviewersHelp(all.length, WS_FEEDBACK_MAX_REVIEWERS)}</p>
          <div className={styles.addRow}>
            <PersonPicker
              label={FEEDBACK.newRequest.addPerson}
              value={candidate}
              onChange={(person) => {
                setCandidate(person);
                setErrors((prev) => ({ ...prev, pick: undefined }));
              }}
              {...fieldError(errors.pick)}
              excludeIds={[...(subject ? [subject.id] : []), ...reviewers.map((chosen) => chosen.person.id)]}
            />
            <Select<{ id: string; name: string }>
              label={FEEDBACK.newRequest.addRelationship}
              items={ADDABLE}
              value={relationship}
              onChange={(key) => setRelationship(ADDABLE.find((option) => option.id === key)?.id ?? 'peer')}
            >
              {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
            </Select>
            <Button onPress={add}>
              {FEEDBACK.newRequest.add}
            </Button>
          </div>
          {reviewers.length === 0 ? (
            <p className={reviewerError ? styles.errorText : styles.muted}>{reviewerError ?? FEEDBACK.newRequest.none}</p>
          ) : (
            <ul className={styles.reviewerList} role="list">
              {reviewers.map((chosen) => (
                <li key={chosen.person.id} className={styles.reviewerRow}>
                  <Avatar name={chosen.person.displayName} size="md" />
                  <span className={styles.reviewerWords}>
                    <span className={styles.personName}>{chosen.person.displayName}</span>
                  </span>
                  <StatusChip>{FEEDBACK.relationship[chosen.relationship]}</StatusChip>
                  <Button size="sm" variant="quiet" aria-label={FEEDBACK.newRequest.remove(chosen.person.displayName)} onPress={() => setReviewers((list) => list.filter((entry) => entry.person.id !== chosen.person.id))}>
                    {FEEDBACK.newRequest.removeLabel}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {reviewers.length > 0 && reviewerError ? <p className={styles.errorText}>{reviewerError}</p> : null}
        </section>

        <p className={styles.muted}>{FEEDBACK.newRequest.defaults(dueOn, anonymity)}</p>
        <MoreOptions label={FEEDBACK.newRequest.more} forceOpen={dueError !== undefined}>
          <Checkbox label={FEEDBACK.newRequest.includeSelf} description={FEEDBACK.newRequest.includeSelfHelp} isSelected={includeSelf} onChange={setIncludeSelf} />
          <DateInput
            label={FEEDBACK.newRequest.due}
            value={dueOn}
            onChange={(value) => {
              setDueOn(value);
              setErrors((prev) => ({ ...prev, due: undefined }));
            }}
            min={istToday()}
            description={FEEDBACK.newRequest.dueHelp}
            {...fieldError(dueError)}
          />

          <RadioGroup
            label={FEEDBACK.newRequest.anonymity}
            layout="stacked"
            value={anonymity}
            onChange={(value) => setAnonymity(value === 'named' ? 'named' : 'anonymous')}
          >
            <Radio value="anonymous" description={FEEDBACK.newRequest.anonymousHelp}>
              {FEEDBACK.newRequest.anonymous}
            </Radio>
            <Radio value="named" description={FEEDBACK.newRequest.namedHelp}>
              {FEEDBACK.newRequest.named}
            </Radio>
          </RadioGroup>

        </MoreOptions>

        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}

export function GiveDrawer(): ReactNode {
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const [to, setTo] = useState<PickedPerson | null>(null);
  const [note, setNote] = useState('');
  const [share, setShare] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'to' | 'note', string | undefined>>>({});

  const send = useWrite(
    (api, body: WsFeedbackGive, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-268'], { body, idempotencyKey: key }).then((answer) => answer.data),
    {
      invalidates: [['feedback'], ['home']],
      onDone: () => {
        toast.success(FEEDBACK.give.sent(to?.displayName ?? ''), { description: FEEDBACK.give.sentNext });
        setTo(null);
        setNote('');
        setShare(false);
        overlay.close();
      },
    },
  );

  const submit = (): void => {
    const found: typeof errors = {};
    if (to === null) found.to = FEEDBACK.give.toRequired;
    if (note.trim() === '') found.note = FEEDBACK.give.noteRequired;
    else if (note.trim().length > WS_FEEDBACK_NOTE_MAX) found.note = FEEDBACK.give.noteTooLong;
    setErrors(found);
    if (Object.keys(found).length > 0 || to === null) return;
    send.mutate({ subjectId: to.id, note: note.trim(), shareWithManager: share });
  };

  const refused = writeMessage(send.error);
  return (
    <Drawer
      title={FEEDBACK.give.title}
      description={FEEDBACK.give.description}
      isOpen={overlay.value === 'feedback'}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{FEEDBACK.give.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={FEEDBACK.give.sending} onPress={submit}>
            {FEEDBACK.give.send}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <PersonPicker
          label={FEEDBACK.give.to}
          value={to}
          onChange={(person) => {
            setTo(person);
            setErrors((prev) => ({ ...prev, to: undefined }));
          }}
          excludeIds={[session.person.id]}
          isRequired
          {...fieldError(errors.to)}
        />
        <TextArea
          label={FEEDBACK.give.note}
          description={FEEDBACK.give.noteHelp}
          value={note}
          onChange={(value) => {
            setNote(value);
            setErrors((prev) => ({ ...prev, note: undefined }));
          }}
          isRequired
          {...fieldError(errors.note)}
        />
        <Checkbox label={FEEDBACK.give.share} description={FEEDBACK.give.shareHelp} isSelected={share} onChange={setShare} />
        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}
