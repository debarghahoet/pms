// Amend (09 SCR-05 "Author: Amend (reason)", BR-32, B-08), as the form inside the amend drawer, in FormShell's `submit-only` (CMP-38):
// the shared check-in's answers again, with a reason, as a new version that opens the acknowledgement again (D87). Its items stay as the
// version listed them. Nothing is saved before the submit: the shared version stands meanwhile. It always comes a part at a time, so no part scrolls the drawer.
import type { RecordFull } from '@pms/contracts/api';
import { Button, FormShell, toast } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { istToday } from '../../../format.ts';
import { VIEW_AS, useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { StepBody } from '../../_kit/StepBody.tsx';
import { useSteps } from '../../_kit/useSteps.ts';
import { ReasonFields } from '../amend/ReasonFields.tsx';
import checkins from '../checkins.module.css';
import { RefusalDialog } from '../components/RefusalDialog.tsx';
import { VisibleToLine } from '../components/VisibleToLine.tsx';
import { AMEND, EDITOR } from '../copy.ts';
import { checkinParts } from '../fields/CheckinFields.tsx';
import { type AmendReasonValue, type CheckinValues, type FieldError, FIELD_IDS, amendBody, amendValues, editorModel, validateAmend, seenByText } from '../model.ts';
import { CHECKIN_KEYS, amendRecord } from '../queries.ts';
import { type Refusal, refusalOf } from '../refusal.ts';
import styles from './drawer.module.css';

/** What was typed in an amend and not sent: kept by the drawer's owner, which outlives a close, until the amend is sent. */
export interface AmendTyped {
  values: CheckinValues;
  reason: AmendReasonValue;
}

export interface AmendFormProps {
  /** The shared record, in the author's `full` view. */
  record: RecordFull;
  /** Closes the drawer without amending. */
  onCancel: () => void;
  /** What was typed in an earlier opening of this version, or null: the form starts from it, not from the version's own answers. */
  typed: AmendTyped | null;
  /** Each change, so a close does not lose what was typed; null once the amend is sent. */
  onTyped: (typed: AmendTyped | null) => void;
}

export function AmendForm({ record, onCancel, typed, onTyped }: AmendFormProps): ReactNode {
  const { api, queryClient, session } = useWorkspace();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const blockedId = useId();
  const me = session.person.id;
  const [today] = useState(istToday);
  const model = useMemo(() => editorModel(record.form), [record.form]);
  const [values, setValues] = useState(() => typed?.values ?? amendValues(model, record));
  const [reason, setReason] = useState<AmendReasonValue>(() => typed?.reason ?? { code: null, note: '' });
  const latest = useRef<AmendTyped>({ values, reason });
  const change = (patch: Partial<AmendTyped>): void => {
    latest.current = { ...latest.current, ...patch };
    setValues(latest.current.values);
    setReason(latest.current.reason);
    onTyped(latest.current);
  };
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const check = () => {
    const found = validateAmend(model, values, reason, today);
    setErrors(found);
    return found;
  };

  const onSubmit = async () => {
    try {
      const data = await amendRecord(api, record.id, amendBody(model, values, reason));
      queryClient.setQueryData(CHECKIN_KEYS.record(record.id), data); // the page behind shows the new version, as this visit has it
      onTyped(null); // sent: nothing is left to keep
      toast.success(AMEND.done);
      await router.navigate({ to: '/check-ins/$recordId', params: { recordId: record.id }, search: {}, replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
      throw error;
    }
  };

  const reasonPart = {
    id: 'reason',
    label: AMEND.reasonPart,
    owns: (fieldId: string) => fieldId === FIELD_IDS.reason || fieldId === FIELD_IDS.reasonNote,
    content: <ReasonFields reason={reason} onChange={(patch) => change({ reason: { ...latest.current.reason, ...patch } })} errors={errors} />,
  };
  const parts = checkinParts({ model, values, onChange: (patch: Partial<CheckinValues>) => change({ values: { ...latest.current.values, ...patch } }), errors, record, today, me, amend: true }, [reasonPart]);
  const seen = seenByText(record.visibleTo, me);
  const steps = useSteps(parts, check, onSubmit);
  return (
    <FormShell
      layout="drawer"
      label={AMEND.drawerTitle}
      variant="submit-only"
      visibleTo={
        <div className={styles.intro}>
          <p className={styles.who}>{AMEND.title(record.subject.displayName)}</p>
          {seen === null ? null : <VisibleToLine text={seen} />}
        </div>
      }
      errors={errors}
      {...steps.shell}
      submitLabel={AMEND.submit(record.subject.displayName)}
      pendingLabel={AMEND.submitting}
      hint={EDITOR.submitHint}
      secondary={<Button onPress={onCancel}>{AMEND.cancel}</Button>}
      {...(viewOnly ? { blockedReasonId: blockedId } : {})}
    >
      <StepBody steps={steps} label={AMEND.stepsLabel} labels={EDITOR.steps} />
      {/* the reason a blocked Submit names: view only, as the bar above the page says */}
      <span id={blockedId} className={checkins.visuallyHidden}>
        {viewOnly ? VIEW_AS.viewOnly : null}
      </span>
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </FormShell>
  );
}
