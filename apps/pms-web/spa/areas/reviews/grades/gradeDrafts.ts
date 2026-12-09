// The grade scale as it is edited: a list of drafts, each with an id of its own so a card keeps its place while its name
// changes, and the checks the form runs before it sends the scale. Pure, so it is tested alone.
import type { WsGrade, WsReviewBand } from '@pms/contracts/api';
import { REVIEWS } from '../copy.ts';
import { charLength } from '../model.ts';

const G = REVIEWS.grades;

/** A grade as it is edited: its key is null until it has been saved once. */
export interface GradeDraft {
  readonly id: string;
  readonly key: string | null;
  readonly label: string;
  readonly description: string;
  readonly band: WsReviewBand;
  readonly share: number | null;
}

/** The contract's limits on a grade (`WsGrade`): its name and what it means, and how many grades a scale holds. */
export const LABEL_MAX = 60;
export const DESCRIPTION_MAX = 300;
export const GRADES_MIN = 2;
export const GRADES_MAX = 10;

export const draftOf = (grade: WsGrade): GradeDraft => ({ id: grade.key, key: grade.key, label: grade.label, description: grade.description, band: grade.band, share: grade.expectedShare });

/** An empty grade for "Add a grade". `serial` makes its id unique among the drafts. */
export const blankDraft = (serial: number): GradeDraft => ({ id: `new-${serial}`, key: null, label: '', description: '', band: 'medium', share: null });

export interface GradeErrors {
  readonly labels: ReadonlyMap<string, string>;
  readonly descriptions: ReadonlyMap<string, string>;
  readonly shares: string | null;
  readonly count: string | null;
}

export function checkGrades(drafts: readonly GradeDraft[]): GradeErrors {
  const labels = new Map<string, string>();
  const descriptions = new Map<string, string>();
  const seen = new Set<string>();
  for (const draft of drafts) {
    const label = draft.label.trim();
    if (label === '') labels.set(draft.id, G.errors.label);
    else if (charLength(label) > LABEL_MAX) labels.set(draft.id, G.errors.labelLong);
    else if (seen.has(label.toLowerCase())) labels.set(draft.id, G.errors.labelTwice);
    seen.add(label.toLowerCase());
    if (charLength(draft.description.trim()) > DESCRIPTION_MAX) descriptions.set(draft.id, G.errors.descriptionLong);
  }
  const shares = drafts.map((draft) => draft.share);
  const some = shares.some((share) => share !== null);
  const total = shares.reduce<number>((sum, share) => sum + (share ?? 0), 0);
  return {
    labels,
    descriptions,
    shares: some && (shares.some((share) => share === null) || total !== 100) ? G.errors.shares : null,
    count: drafts.length < GRADES_MIN || drafts.length > GRADES_MAX ? G.errors.count : null,
  };
}

/** True when the scale has something to say: a name, a description, the shares or the count. */
export const hasErrors = (errors: GradeErrors): boolean => errors.labels.size > 0 || errors.descriptions.size > 0 || errors.shares !== null || errors.count !== null;
