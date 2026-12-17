// The optional Goal field of the target form: a searchable list of the goals the target may count toward (the company's, the
// department's and the person's own, active in the target's dates), each named with its level, and "No goal" to start with.
// A goal that stops fitting (the dates moved to another quarter) is let go of, so the form never sends one the server would refuse.
import { ComboBox, type ComboBoxItem } from '@pms/ui';
import { type ReactNode, useEffect, useMemo } from 'react';
import { TARGETS } from '../copy.ts';
import { NO_GOAL } from './targetValues.ts';
import type { GoalChoices } from './useGoalChoices.ts';

/** A goal's level as its choice names it: "Company", the department's name, or "Personal". */
export function levelWords(choice: GoalChoices['items'][number]): string {
  return choice.level === 'department' ? (choice.departmentName ?? TARGETS.form.goalLevel.company) : TARGETS.form.goalLevel[choice.level];
}

export interface GoalFieldProps {
  choices: GoalChoices;
  /** The chosen goal's id, or `NO_GOAL`. */
  value: string;
  onChange: (id: string) => void;
  errorMessage?: string | undefined;
}

export function GoalField({ choices, value, onChange, errorMessage }: GoalFieldProps): ReactNode {
  const items = useMemo<ComboBoxItem[]>(() => [{ id: NO_GOAL, label: TARGETS.form.noGoal }, ...choices.items.map((g) => ({ id: g.id, label: g.title, description: levelWords(g) }))], [choices.items]);
  const fits = value === NO_GOAL || choices.items.some((g) => g.id === value);
  useEffect(() => {
    if (choices.ready && !fits) onChange(NO_GOAL);
  }, [choices.ready, fits, onChange]);
  return (
    <ComboBox
      label={TARGETS.form.goal}
      description={choices.loading ? TARGETS.form.goalLoading : TARGETS.form.goalHelp}
      items={items}
      selectedKey={fits ? value : NO_GOAL}
      onSelectionChange={(key) => onChange(key ?? NO_GOAL)}
      isLoading={choices.loading}
      emptyText={TARGETS.form.goalNone}
      loadingText={TARGETS.form.goalLoading}
      {...(errorMessage === undefined ? {} : { errorMessage })}
    />
  );
}
