// Amend (09 SCR-05 "Author: Amend (reason)", BR-32, B-08), in FormShell's `submit-only` (CMP-38): the shared
// check-in's answers again, with a reason, as a new version that opens the acknowledgement again (D87). Its items stay
// as the version listed them. Nothing is saved before the submit: the shared version stands meanwhile.
import type { RecordFull } from '@pms/contracts/api';
import { FormShell, FormSteps, Link } from '@pms/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { istToday } from '../../../format.ts';
import { NotFoundPage } from '../../../routing/outcomes.tsx';
import { Page } from '../../../shared/layout.tsx';
import { VIEW_AS, useViewOnly } from '../../../shared/viewAs/index.ts';
import checkins from '../checkins.module.css';
import { RefusalDialog } from '../components/RefusalDialog.tsx';
import { VisibleToLine } from '../components/VisibleToLine.tsx';
import { AMEND, EDITOR } from '../copy.ts';
import { STEP_LABELS, useSteps } from '../../_kit/useSteps.ts';
import { checkinParts } from '../fields/CheckinFields.tsx';
import { type AmendReasonValue, type CheckinValues, type FieldError, FIELD_IDS, amendBody, amendValues, editorModel, validateAmend, visibleToParts } from '../model.ts';
import { amendRecord, recordQuery, showNext } from '../queries.ts';
import { type Refusal, refusalOf } from '../refusal.ts';
import { ReasonFields } from './ReasonFields.tsx';

const amendApi = getRouteApi('/signed-in/check-ins/$recordId/amend');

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
  const viewOnly = useViewOnly();
  const blockedId = useId();
  const me = session.person.id;
  const [today] = useState(istToday);
  const model = useMemo(() => editorModel(record.form), [record.form]);
  const [values, setValues] = useState(() => amendValues(model, record));
  const [reason, setReason] = useState<AmendReasonValue>({ code: null, note: '' });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const recordHref = `/check-ins/${record.id}`;

  const check = () => {
    const found = validateAmend(model, values, reason, today);
    setErrors(found);
    return found;
  };

  const onSubmit = async () => {
    try {
      const data = await amendRecord(api, record.id, amendBody(model, values, reason));
      showNext(queryClient, data);
      await navigate({ to: '/check-ins/$recordId', params: { recordId: record.id }, replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
      throw error;
    }
  };

  const steps = useSteps(
    checkinParts(
      { model, values, onChange: (patch: Partial<CheckinValues>) => setValues((current) => ({ ...current, ...patch })), errors, record, today, me, amend: true },
      [
        {
          id: 'reason',
          label: AMEND.reasonPart,
          owns: (fieldId) => fieldId === FIELD_IDS.reason || fieldId === FIELD_IDS.reasonNote,
          content: <ReasonFields reason={reason} onChange={(patch) => setReason((current) => ({ ...current, ...patch }))} errors={errors} />,
        },
      ],
    ),
    check,
    onSubmit,
  );
  return (
    <Page width="measure" title={AMEND.title(record.subject.displayName)} documentTitle={AMEND.documentTitle} back={{ href: recordHref, label: AMEND.back }}>
      <FormShell
        variant="submit-only"
        visibleTo={<VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />}
        errors={errors}
        {...steps.shell}
        submitLabel={AMEND.submit(record.subject.displayName)}
        pendingLabel={AMEND.submitting}
        hint={EDITOR.submitHint}
        secondary={
          <Link variant="standalone" href={recordHref}>
            {AMEND.cancel}
          </Link>
        }
        {...(viewOnly ? { blockedReasonId: blockedId } : {})}
      >
        <FormSteps aria-label={AMEND.stepsLabel} steps={steps.steps} current={steps.current} onCurrentChange={steps.onCurrentChange} labels={STEP_LABELS} />
      </FormShell>
      {/* the reason a blocked Submit names: view only, as the bar above the page says */}
      <span id={blockedId} className={checkins.visuallyHidden}>
        {viewOnly ? VIEW_AS.viewOnly : null}
      </span>
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </Page>
  );
}
