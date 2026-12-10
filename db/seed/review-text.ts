// The words of the demo reviews: a person's self review and their manager's assessment, as the app stores them sealed in
// `ws_review.self_ct` and `ws_review.manager_ct` (modules/workspace/reviews/reads.ts: StoredSelf, StoredManager). Short,
// synthetic and work-generic: no names, no company or product names. Each text is picked from a small pool by a stable
// hash of the person's key, so the same person always gets the same words and a run of the seed repeats itself.
import { seedId } from './ids.ts';

export type Grade = 'outstanding' | 'exceeds' | 'meets' | 'partially_meets' | 'needs_improvement';
export type Potential = 'low' | 'medium' | 'high';

/** The cycle's questions, in the order the app stores answers: one answer each, the way its kind wants it. */
export const QUESTION_LIST = [
  { id: 'achievements', kind: 'text', text: 'What are you most proud of this half?', required: true },
  { id: 'growth', kind: 'text', text: 'What would you like to get better at next?', required: false },
] as const;

const hash = (key: string, salt: string): number => Number.parseInt(seedId('review-text', salt, key).slice(0, 8), 16);
const pick = <T>(pool: readonly T[], key: string, salt: string): T => pool[hash(key, salt) % pool.length] as T;

const ACHIEVEMENTS: readonly string[] = [
  'I finished the main piece of work I owned this half on the date we agreed, and handed it over with notes the next person could follow without me.',
  'I took on a messy, long-running problem nobody wanted and broke it into small steps. Most of it is now closed, and the rest has a clear plan.',
  'I made our weekly routines lighter. Fewer things reach me late, and the team now knows what is blocked before the meeting starts.',
  'I helped two newer colleagues become independent. They now pick up their own tasks, and I spend far less time answering the same questions.',
  'I delivered the project I was asked to lead without surprises. I flagged the two risks early, and both were handled before they cost us time.',
  'I improved the quality of what I hand over: fewer corrections after review, and clearer write-ups that other teams have started to reuse.',
  'I stayed steady through a busy stretch. I kept my commitments, told people early when something would slip, and caught up before the deadline.',
  'I started measuring the outcome of my work instead of only finishing it, which let me drop one task that was not helping anyone.',
];

const GROWTH: readonly string[] = [
  'Estimating work more carefully, so I can promise dates I am sure of.',
  'Speaking up earlier in discussions instead of sending my view afterwards.',
  'Delegating more, and trusting colleagues with parts of the work I tend to keep.',
  'Going deeper on the planning side, so smaller tasks fit a bigger picture.',
  'Writing shorter, clearer updates for people who are not close to the detail.',
  'Giving feedback sooner and more directly, while the work is still fresh.',
];

/** Their own view of the grade: the manager's, a step up for some, a step down for a few, so the two do not always match. */
const SCALE: readonly Grade[] = ['outstanding', 'exceeds', 'meets', 'partially_meets', 'needs_improvement'];
function suggested(key: string, grade: Grade | null): Grade {
  if (grade === null) return pick<Grade>(['meets', 'exceeds', 'meets'], key, 'suggested-waiting');
  const at = SCALE.indexOf(grade);
  const shift = hash(key, 'suggested') % 4 === 0 ? -1 : 0;
  return SCALE[Math.min(SCALE.length - 1, Math.max(0, at + shift))] as Grade;
}

export interface StoredSelfText {
  readonly answers: readonly { questionId: string; rating: null; text: string | null }[];
  readonly suggestedGrade: Grade;
}

/** A self review: an answer to each of the cycle's questions (the optional one is left blank for a few), and the grade they suggest. */
export function selfReview(key: string, managerGrade: Grade | null): StoredSelfText {
  return {
    answers: [
      { questionId: 'achievements', rating: null, text: pick(ACHIEVEMENTS, key, 'achievements') },
      { questionId: 'growth', rating: null, text: hash(key, 'growth-blank') % 7 === 0 ? null : pick(GROWTH, key, 'growth') },
    ],
    suggestedGrade: suggested(key, managerGrade),
  };
}

const COMMENTS: Readonly<Record<Grade, readonly string[]>> = {
  outstanding: [
    'Delivered well beyond what the role asks this half. They took on the hardest problems, finished them cleanly, and made the people around them better.',
    'A standout half: consistently ahead of plan, with work that others now use as the example. They raise the level of the whole team.',
    'Clearly the strongest contributor in the team this half. Complex work lands on time, and they bring the team along instead of working alone.',
  ],
  exceeds: [
    'A strong half. They finished more than planned, kept the quality high, and were the person others turned to when something was stuck.',
    'Reliably ahead of what the role asks. They look after the details, share what they learn, and have started to guide newer colleagues.',
    'Very good work this half, with clear ownership of their area. A little more planning ahead would make a strong half an outstanding one.',
  ],
  meets: [
    'A solid half. They met their goals, kept commitments, and could be relied on when it counted. Next step is to take on something a size larger.',
    'Does what the role asks, steadily and without drama. Communication is good; I would like to see them offer their view earlier.',
    'Good, dependable work. Goals were met with only small slips, which they flagged in time. Their next growth is in planning bigger pieces of work.',
  ],
  partially_meets: [
    'Some of what the role asks was done well, but two goals slipped without warning. We have agreed on smaller steps and a weekly check-in.',
    'Progress is visible, though quality varied and deadlines were missed more than once. With clearer priorities I expect a steadier next half.',
  ],
  needs_improvement: [
    'Not yet at the level the role asks. Several commitments were missed and the quality of finished work needed rework. We have a plan with weekly checkpoints and support.',
  ],
};

const PROMOTION_NOTES: readonly string[] = [
  'Already working at the next level: owns a larger area, makes sound calls, and is trusted by other teams.',
  'Has covered the duties of the next role for two quarters and the team relies on their judgement.',
  'Consistently delivers beyond the current role and is guiding others; ready for more scope.',
];

export interface StoredManagerText {
  readonly comments: string;
  readonly proposedGrade: Grade | null;
  readonly proposedPotential: Potential | null;
  readonly promotionRecommended: boolean;
  readonly promotionNote: string;
}

/** A few at the top are put forward: an outstanding grade with high potential, or an exceeding one with high potential for every other one. */
export function recommendsPromotion(key: string, grade: Grade, potential: Potential): boolean {
  return potential === 'high' && (grade === 'outstanding' || (grade === 'exceeds' && hash(key, 'promotion') % 2 === 0));
}

/** A manager's assessment, in line with the grade and potential they proposed. */
export function managerAssessment(key: string, grade: Grade, potential: Potential | null, promote: boolean): StoredManagerText {
  return {
    comments: pick(COMMENTS[grade], key, `comments-${grade}`),
    proposedGrade: grade,
    proposedPotential: potential,
    promotionRecommended: promote,
    promotionNote: promote ? pick(PROMOTION_NOTES, key, 'promotion-note') : '',
  };
}
