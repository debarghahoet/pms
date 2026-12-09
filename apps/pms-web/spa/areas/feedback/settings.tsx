// The admin's page for the default questions every new request copies: add, reword, reorder and remove, as a rating
// from 1 to 5 or as written text. Requests already sent keep the questions they were sent with.
import type { WsFeedbackSettings, WsQuestion, WsQuestionSet } from '@pms/contracts/api';
import { WS_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { Button, Checkbox, type FormError, FormShell, InlineMessage, Select, SelectItem, TextField, toast } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { FEEDBACK } from './copy.ts';
import styles from './feedback.module.css';
import { useFeedbackRoles } from './frame.tsx';
import { fieldError } from './parts.tsx';

const settingsApi = getRouteApi('/signed-in/feedback/settings');
const MAX_QUESTIONS = 20;
const MAX_NOTE_ID = 'feedback-settings-max';
const TEXT_MAX = 300;
const KINDS = [
  { id: 'rating', name: FEEDBACK.settings.kinds.rating },
  { id: 'text', name: FEEDBACK.settings.kinds.text },
] as const;

export function SettingsPage(): ReactNode {
  const { data, outOfDate } = settingsApi.useLoaderData();
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  const back = { href: '/feedback', label: FEEDBACK.settings.back };
  const toList = () => void navigate({ to: '/feedback' });

  if (!admin) {
    return (
      <Page title={FEEDBACK.settings.title} width="measure" back={back}>
        <PageEmpty title={FEEDBACK.settings.adminOnly.title} action={<Button variant="primary" onPress={toList}>{FEEDBACK.settings.adminOnly.action}</Button>}>
          {FEEDBACK.settings.adminOnly.body}
        </PageEmpty>
      </Page>
    );
  }
  if (data === null) {
    return (
      <Page title={FEEDBACK.settings.title} width="measure" back={back}>
        <PageError>{FEEDBACK.settings.failed}</PageError>
      </Page>
    );
  }
  return (
    <Page title={FEEDBACK.settings.title} width="measure" back={back} meta={FEEDBACK.settings.visibleTo}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <p className={styles.note}>{FEEDBACK.settings.intro}</p>
      {viewOnly ? <InlineMessage variant="info">{FEEDBACK.viewOnly}</InlineMessage> : <QuestionsForm initial={data.questions} />}
    </Page>
  );
}

interface Row extends WsQuestion {
  /** A stable key for the row while it is edited; the question's id once saved. */
  key: string;
}

/** A question id the API takes: a letter, then letters, digits and underscores, not one already in use. */
function freshId(rows: readonly Row[]): string {
  let n = rows.length + 1;
  while (rows.some((row) => row.id === `question_${String(n)}`)) n += 1;
  return `question_${String(n)}`;
}

const fieldId = (key: string): string => `setting-${key}`;

function QuestionsForm({ initial }: { initial: WsQuestionSet }): ReactNode {
  const [rows, setRows] = useState<Row[]>(() => initial.map((question) => ({ ...question, key: question.id })));
  const [errors, setErrors] = useState<FormError[]>([]);

  const save = useWrite<WsQuestionSet, WsFeedbackSettings>(
    (api, questions, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-270'], { body: { questions }, idempotencyKey: key }).then((answer) => answer.data),
    {
      invalidates: [['feedback']],
      onDone: () => {
        toast.success(FEEDBACK.settings.saved, { description: FEEDBACK.settings.savedNext });
      },
    },
  );

  const change = (key: string, patch: Partial<WsQuestion>): void => setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const validate = (): FormError[] => {
    const found: FormError[] = [];
    for (const row of rows) {
      const text = row.text.trim();
      if (text === '') found.push({ fieldId: fieldId(row.key), message: FEEDBACK.settings.textRequired });
      else if (text.length > TEXT_MAX) found.push({ fieldId: fieldId(row.key), message: FEEDBACK.settings.textTooLong });
    }
    setErrors(found);
    return found;
  };

  const message = writeMessage(save.error);
  return (
    <FormShell
      variant="submit-only"
      errors={errors}
      validate={validate}
      onSubmit={() => save.mutateAsync(rows.map((row) => ({ id: row.id, kind: row.kind, required: row.required, text: row.text.trim() })))}
      submitLabel={FEEDBACK.settings.save}
      pendingLabel={FEEDBACK.settings.saving}
      hint={FEEDBACK.respond.hint}
    >
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
      {rows.map((row, index) => (
        <section key={row.key} className={styles.questionCard} aria-label={FEEDBACK.settings.question(index + 1)}>
          <h2 className={styles.fieldTitle}>{FEEDBACK.settings.question(index + 1)}</h2>
          <TextField
            id={fieldId(row.key)}
            label={FEEDBACK.settings.text}
            value={row.text}
            onChange={(text) => change(row.key, { text })}
            {...fieldError(errors.find((error) => error.fieldId === fieldId(row.key))?.message)}
          />
          <Select<{ id: string; name: string }>
            label={FEEDBACK.settings.kind}
            items={KINDS}
            value={row.kind}
            onChange={(key) => change(row.key, { kind: key === 'text' ? 'text' : 'rating' })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
          <Checkbox label={FEEDBACK.settings.required} isSelected={row.required} onChange={(required) => change(row.key, { required })} />
          <div className={styles.rowActions}>
            {rows.length > 1 ? (
              <Button size="sm" variant="quiet" aria-label={FEEDBACK.settings.remove(index + 1)} onPress={() => setRows((list) => list.filter((entry) => entry.key !== row.key))}>
                {FEEDBACK.settings.removeLabel}
              </Button>
            ) : (
              <p className={styles.muted}>{FEEDBACK.settings.minNeeded}</p>
            )}
          </div>
        </section>
      ))}
      <div className={styles.addQuestion}>
        <Button
          {...(rows.length >= MAX_QUESTIONS ? { disabledReasonId: MAX_NOTE_ID } : {})}
          onPress={() => setRows((list) => [...list, { key: freshId(list), id: freshId(list), kind: 'text', text: '', required: false }])}
        >
          {FEEDBACK.settings.add}
        </Button>
        {rows.length >= MAX_QUESTIONS ? (
          <p className={styles.muted} id={MAX_NOTE_ID}>
            {FEEDBACK.settings.maxReached}
          </p>
        ) : null}
      </div>
    </FormShell>
  );
}
