import type { WsInsightsPerson } from '@pms/contracts/api';
import { INSIGHTS } from '../../copy.ts';

/** A person's line of role: their designation and department, or words for a person who has neither. */
export function roleLine(person: WsInsightsPerson['person']): string {
  return INSIGHTS.people.role(person.designation, person.department?.name ?? null) || INSIGHTS.people.noRole;
}
