// Amend (09 SCR-05 "Author: Amend (reason)", BR-32, B-08): the shared check-in's answers again, with a reason, as a
// new version that opens the acknowledgement again (D87). Its items stay as the version listed them. No autosave:
// nothing is shared until the amendment is submitted, and the shared version stands meanwhile.
import { RECORD_ENDPOINTS, type RecordFull } from '@pms/contracts/api';
import { Button, Link, PageHeader, Radio, RadioGroup, TextField } from '@pms/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type FormEvent, type KeyboardEvent, type ReactNode, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { istToday } from '../../format.ts';
import { NotFoundPage } from '../../routing/outcomes.tsx';
import styles from './checkins.module.css';
import { AMEND, EDITOR } from './copy.ts';
import { CheckinFields } from './fields.tsx';
import {
  type AmendReason,
  type AmendReasonValue,
  type CheckinValues,
  FIELD_IDS,
  type FieldError,
  REASON_NOTE_MAX,
  amendBody,
  amendValues,
  editorModel,
  validateAmend,
  visibleToParts,
} from './model.ts';
import { ActionBar, ErrorSummary, type Refusal, RefusalDialog, VisibleToLine, errorProps, refusalOf } from './parts.tsx';
import { recordQuery, showNext } from './queries.ts';

const amendApi = getRouteApi('/signed-in/check-ins/$recordId/amend');

const REASONS: readonly AmendReason[] = ['correction', 'added_detail', 'other'];

export function AmendPage(): ReactNode {
  const { recordId } = amendApi.useParams();
  const { api } = amendApi.useRouteContext();
  const { data: record } = useSuspenseQuery(recordQuery(api, recordId));
  if (record.view !== 'full') return <NotFoundPage />; // the loader has refused it already
  return <AmendForm key={record.version} record={record} />;
}

function AmendForm({ record }: { record: RecordFull }): ReactNode {
  const { api, queryClient, session } = amendApi.useRouteContext();
  const navigate = useNavigate();
  const me = session.person.id;
  const [today] = useState(istToday);
  const model = useMemo(() => editorModel(record.form), [record.form]);
  const [values, setValues] = useState(() => amendValues(model, record));
  const [reason, setReason] = useState<AmendReasonValue>({ code: null, note: '' });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const recordHref = `/check-ins/${record.id}`;

  const submit = async () => {
    if (submitting) return;
    const found = validateAmend(model, values, reason, today);
    if (found.length > 0) {
      flushSync(() => setErrors(found));
      summary.current?.focus();
      return;
    }
    setErrors([]);
    setSubmitting(true);
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-018'], {
        params: { id: record.id },
        body: amendBody(model, values, reason),
        idempotencyKey: newIdempotencyKey(),
      });
      showNext(queryClient, data);
      await navigate({ to: '/check-ins/$recordId', params: { recordId: record.id }, replace: true });
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.defaultPrevented) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  };

  return (
    <div className={styles.page}>
      <PageHeader title={AMEND.title(record.subject.displayName)} documentTitle={AMEND.documentTitle} back={{ href: recordHref, label: AMEND.back }} />
      <VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />
      <ErrorSummary ref={summary} errors={errors} />
      <form className={styles.form} noValidate onSubmit={onSubmit} onKeyDown={onKeyDown}>
        <CheckinFields
          model={model}
          values={values}
          onChange={(patch: Partial<CheckinValues>) => setValues((current) => ({ ...current, ...patch }))}
          errors={errors}
          record={record}
          today={today}
          me={me}
          amend
        />
        <RadioGroup
          id={FIELD_IDS.reason}
          label={AMEND.reasonLabel}
          layout="stacked"
          value={reason.code}
          onChange={(code) => setReason((current) => ({ ...current, code: code as AmendReason }))}
          {...errorProps(errors, FIELD_IDS.reason)}
        >
          {REASONS.map((code) => (
            <Radio key={code} value={code}>
              {AMEND.reasons[code]}
            </Radio>
          ))}
        </RadioGroup>
        <TextField
          id={FIELD_IDS.reasonNote}
          label={AMEND.noteLabel}
          description={EDITOR.count([...reason.note].length, REASON_NOTE_MAX)}
          value={reason.note}
          onChange={(note) => setReason((current) => ({ ...current, note }))}
          {...errorProps(errors, FIELD_IDS.reasonNote)}
        />
        <ActionBar>
          <Button variant="primary" isPending={submitting} pendingLabel={AMEND.submitting} onPress={() => void submit()}>
            {AMEND.submit(record.subject.displayName)}
          </Button>
          <Link variant="standalone" href={recordHref}>
            {AMEND.cancel}
          </Link>
        </ActionBar>
      </form>
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </div>
  );
}
