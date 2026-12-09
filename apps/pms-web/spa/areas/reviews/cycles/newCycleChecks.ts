// What the new-cycle form checks before it sends anything, in the form's own words. Pure, so it is tested alone.
import { WS_REVIEW_LIMITS, type WsReviewCycleBody } from '@pms/contracts/api';
import { REVIEWS } from '../copy.ts';

const E = REVIEWS.cycles.new.errors;

export interface NewCycleErrors {
  name?: string;
  periodFrom?: string;
  periodTo?: string;
  selfDueOn?: string;
  managerDueOn?: string;
  departmentIds?: string;
  scope?: string;
}

export function checkNewCycle(values: WsReviewCycleBody): NewCycleErrors {
  const found: NewCycleErrors = {};
  if (values.name.trim() === '') found.name = E.name;
  else if (values.name.trim().length > WS_REVIEW_LIMITS.name) found.name = E.nameLong;
  if (values.periodFrom === '') found.periodFrom = E.from;
  if (values.periodTo === '' || values.periodTo < values.periodFrom) found.periodTo = E.to;
  if (values.selfDueOn === '') found.selfDueOn = E.selfDue;
  if (values.managerDueOn === '' || values.managerDueOn < values.selfDueOn) found.managerDueOn = E.managerDue;
  if (values.scope === 'departments' && values.departmentIds.length === 0) found.departmentIds = E.departments;
  return found;
}

/** What the API's refusal of a field says, in the form's words. `people` is how many the chosen scope holds. */
export function refusedNewCycle(fields: readonly string[], people: number): NewCycleErrors {
  return {
    ...(fields.includes('periodTo') ? { periodTo: E.to } : {}),
    ...(fields.includes('managerDueOn') ? { managerDueOn: E.managerDue } : {}),
    ...(fields.includes('departmentIds') ? { departmentIds: E.departments } : {}),
    ...(fields.includes('scope') ? { scope: people > WS_REVIEW_LIMITS.people ? E.tooMany : E.people } : {}),
  };
}
