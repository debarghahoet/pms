// The goals a target for these people may count toward in this period, for the form's Goal field and its summary. One read, keyed
// by the people and the dates, so the field and the summary share it. Read only while the field is on screen and the dates are a
// period the server accepts.
import type { WsTargetGoalChoice } from '@pms/contracts/api';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../../shared/workspace.ts';
import { goalChoicesQuery } from '../queries.ts';
import { periodIsValid } from './periods.ts';

export interface GoalChoices {
  readonly items: readonly WsTargetGoalChoice[];
  /** The read is under way (or has not started because the people or dates are not there yet). */
  readonly loading: boolean;
  /** The read has an answer, so what is chosen can be checked against it. */
  readonly ready: boolean;
}

export function useGoalChoices(subjects: readonly string[], periodFrom: string, periodTo: string, enabled: boolean): GoalChoices {
  const { api } = useWorkspace();
  const on = enabled && subjects.length > 0 && periodIsValid(periodFrom, periodTo);
  const read = useQuery({ ...goalChoicesQuery(api, subjects, periodFrom, periodTo), enabled: on });
  return { items: read.data?.items ?? [], loading: on && read.isPending, ready: on && read.isSuccess };
}
