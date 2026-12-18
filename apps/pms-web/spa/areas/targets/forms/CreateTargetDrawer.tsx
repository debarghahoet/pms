// Set a target for one or more people, in a drawer over the page, in three short steps: who, what is measured, and when and
// how. The last step says it all in a summary. Next checks the step it leaves, so a mistake is shown where it was made.
import { toThousandths, WS_TARGET_MAX_SUBJECTS } from '@pms/contracts/api';
import { Button, Drawer, StepButtons, SummaryList } from '@pms/ui';
import { type ReactNode, useRef, useState } from 'react';
import { formatDateRange, istToday } from '../../../format.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { StepIndicator } from '../../_kit/parts.tsx';
import { Note } from '../components/text.tsx';
import { useRefocus } from '../components/useRefocus.ts';
import { TARGETS } from '../copy.ts';
import { formatValue } from '../model.ts';
import { FormStack } from './FormStack.tsx';
import { PeopleChooser } from './PeopleChooser.tsx';
import { TargetWhatFields, TargetWhenFields } from './TargetFields.tsx';
import { newValues, NO_GOAL } from './targetValues.ts';
import { useGoalChoices } from './useGoalChoices.ts';
import { useTargetForm } from './useTargetForm.ts';

const STEPS = ['who', 'what', 'when'] as const;

export function CreateTargetDrawer({ onClose, viewOnly, isOpen = true }: { onClose: () => void; viewOnly: boolean; isOpen?: boolean }): ReactNode {
  const [subjects, setSubjects] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [peopleError, setPeopleError] = useState<string | undefined>(undefined);
  const form = useTargetForm('create', undefined, newValues(istToday()), onClose);
  // each step lands on its first field, so a keyboard carries on from where the step began (the first step has the drawer's own focus)
  const body = useRef<HTMLDivElement | null>(null);
  useRefocus(body, step);
  const peopleOk = (): boolean => {
    const ok = subjects.length >= 1 && subjects.length <= WS_TARGET_MAX_SUBJECTS;
    setPeopleError(ok ? undefined : TARGETS.form.errors.people);
    return ok;
  };
  const next = (): void => {
    if (step === 0 && !peopleOk()) return;
    if (step === 1 && !form.validate('what')) return;
    setStep(step + 1);
  };
  // the last press checks everything and goes back to the first step with something to fix
  const create = (): void => {
    if (!peopleOk()) return setStep(0);
    if (!form.validate('what')) return setStep(1);
    form.submit(subjects);
  };
  const { values } = form;
  // the goals the target may count toward are read on its last step, for the people chosen and the dates picked there
  const goals = useGoalChoices(subjects, values.periodFrom, values.periodTo, step === 2);
  const goalTitle = values.goal === NO_GOAL ? undefined : goals.items.find((g) => g.id === values.goal)?.title;
  return (
    <Drawer
      title={TARGETS.form.createTitle}
      description={TARGETS.form.createDescription}
      size="lg"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable={!form.isPending}
      isKeyboardDismissDisabled={form.isPending}
      footer={
        <>
          <Button slot="close">{TARGETS.form.cancel}</Button>
          {/* Back, Next and Create in slots that keep their place on every step: the footer never moves */}
          <StepButtons
            index={step}
            total={STEPS.length}
            labels={{ previous: TARGETS.form.back, next: TARGETS.form.next, first: TARGETS.form.firstStep }}
            onChange={(to) => (to > step ? next() : form.isPending ? undefined : setStep(to))}
          >
            <Button variant="primary" isPending={form.isPending} pendingLabel={TARGETS.form.creating} onPress={create} {...viewOnlyProps(viewOnly)}>
              {TARGETS.form.create}
            </Button>
          </StepButtons>
        </>
      }
    >
      <div ref={body}>
        <FormStack>
          <StepIndicator label={TARGETS.form.stepsLabel} steps={STEPS.map((id) => TARGETS.form.steps[id])} current={step} progress={TARGETS.form.stepOf} />
          {step === 0 ? <PeopleChooser value={subjects} onChange={setSubjects} errorMessage={peopleError} /> : null}
          {step > 0 ? <Note>{TARGETS.form.allRequired}</Note> : null}
          {step === 1 ? <TargetWhatFields form={form} /> : null}
          {step === 2 ? (
            <>
              <TargetWhenFields form={form} goals={goals} />
              <SummaryList
                items={[
                  { term: TARGETS.form.summary.people, value: TARGETS.form.selected(subjects.length) },
                  { term: TARGETS.form.summary.target, value: TARGETS.form.summaryTarget(values.metricName.trim(), values.targetValue === null ? '' : formatValue(values.unit, toThousandths(values.targetValue))) },
                  { term: TARGETS.form.summary.better, value: TARGETS.form.summaryCounted(TARGETS.direction[values.direction], TARGETS.aggregation[values.aggregation], TARGETS.cadence[values.cadence]) },
                  { term: TARGETS.form.summary.period, value: TARGETS.form.summaryPeriod(values.periodLabel.trim(), formatDateRange(values.periodFrom, values.periodTo)) },
                  ...(goalTitle === undefined ? [] : [{ term: TARGETS.form.summaryGoal, value: goalTitle }]),
                ]}
              />
            </>
          ) : null}
        </FormStack>
      </div>
    </Drawer>
  );
}
