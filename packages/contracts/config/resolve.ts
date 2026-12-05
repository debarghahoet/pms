// Precedence for values with a company default and a programme override (13 §2.3, D6): the programme definition's
// value when present, else the Company settings default. Person- and cycle-level operational values (home (c))
// sit above both and are applied by the engines that own them.
import type { Eligibility } from './common.ts';
import type { CompanySettings } from './companySettings.ts';
import type { ProgrammeDefinition } from './programme.ts';

type ProgrammeEligibility = Eligibility;

export interface EffectiveEligibility {
  conversationFromDay: number; // CFG-081
  ratingTenureDaysMin: number; // CFG-080
  employmentTypes: ProgrammeEligibility['employmentTypes']; // CFG-083
  interns: CompanySettings['eligibility']['interns']; // CFG-082
  onNotice: ProgrammeEligibility['onNotice']; // CFG-084
}

export function effectiveEligibility(eligibility: ProgrammeEligibility, settings: CompanySettings): EffectiveEligibility {
  return {
    conversationFromDay: eligibility.conversationFromDay ?? settings.eligibility.conversationFromDay,
    ratingTenureDaysMin: eligibility.ratingTenureDaysMin ?? settings.eligibility.ratingTenureDaysMin,
    employmentTypes: eligibility.employmentTypes,
    interns: eligibility.interns ?? settings.eligibility.interns,
    onNotice: eligibility.onNotice,
  };
}

/** CFG-085 */
export function effectiveJoinerMinDaysRemaining(programme: ProgrammeDefinition, settings: CompanySettings): number {
  return programme.joinerMinDaysRemaining ?? settings.eligibility.joinerMinDaysRemaining;
}

/** CFG-004; undefined when the programme has no first review. */
export function effectiveFirstReviewDay(programme: ProgrammeDefinition, settings: CompanySettings): number | undefined {
  if (!programme.firstReview) return undefined;
  return programme.firstReview.day ?? settings.calendar.firstReviewDay;
}
