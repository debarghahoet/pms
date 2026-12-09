// @vitest-environment node
// The pure parts of the reviews forms: what each form checks before it sends, and the figures in words. Every word asserted
// is the area's own copy, so a rewording changes one place.
import { WS_REVIEW_LIMITS, type WsAnswer, type WsGrade, type WsQuestion, type WsReviewCycleBody } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { REVIEWS } from './copy.ts';
import { checkNewCycle, refusedNewCycle } from './cycles/newCycleChecks.ts';
import { blankDraft, checkGrades, draftOf, GRADES_MAX, hasErrors } from './grades/gradeDrafts.ts';
import { ANSWER_MAX, charLength } from './model.ts';
import { formatNumber, formatThousandths } from './review/context/figures.ts';
import { checkManager, MANAGER_IDS } from './review/forms/managerChecks.ts';
import { checkSelf, SELF_GRADE_ID, selfFieldId } from './review/forms/selfChecks.ts';

const GRADE = (key: string, label: string, share: number | null): WsGrade => ({ key, label, description: '', band: 'medium', expectedShare: share });

describe('characters', () => {
  it('counts a character outside the basic plane once, as the contract does', () => {
    expect(charLength('abc')).toBe(3);
    expect(charLength('a😀b')).toBe(3);
  });
});

describe('the new cycle form', () => {
  const GOOD: WsReviewCycleBody = { name: 'Half year', periodFrom: '2026-07-01', periodTo: '2026-12-31', selfDueOn: '2026-12-15', managerDueOn: '2027-01-10', scope: 'everyone', departmentIds: [] };

  it('accepts what the defaults fill in', () => {
    expect(checkNewCycle(GOOD)).toEqual({});
  });

  it('says what is wrong beside each field: a blank name, a period backwards, a manager date before the self one, no department', () => {
    const E = REVIEWS.cycles.new.errors;
    expect(checkNewCycle({ ...GOOD, name: '  ', periodTo: '2026-06-30', managerDueOn: '2026-12-01', scope: 'departments', departmentIds: [] })).toEqual({
      name: E.name,
      periodTo: E.to,
      managerDueOn: E.managerDue,
      departmentIds: E.departments,
    });
    expect(checkNewCycle({ ...GOOD, name: 'x'.repeat(WS_REVIEW_LIMITS.name + 1) }).name).toBe(E.nameLong);
  });

  it("puts the API's refusal in the form's words, telling nobody matching from too many", () => {
    const E = REVIEWS.cycles.new.errors;
    expect(refusedNewCycle(['scope'], 0)).toEqual({ scope: E.people });
    expect(refusedNewCycle(['scope'], WS_REVIEW_LIMITS.people + 1)).toEqual({ scope: E.tooMany });
    expect(refusedNewCycle(['periodTo', 'managerDueOn'], 5)).toEqual({ periodTo: E.to, managerDueOn: E.managerDue });
  });
});

describe('the grade scale form', () => {
  const G = REVIEWS.grades.errors;
  const scale = [GRADE('top', 'Top', 60), GRADE('rest', 'Rest', 40)];

  it('accepts a scale whose shares add up to 100, or that has none', () => {
    expect(hasErrors(checkGrades(scale.map(draftOf)))).toBe(false);
    expect(hasErrors(checkGrades(scale.map((grade) => draftOf({ ...grade, expectedShare: null }))))).toBe(false);
  });

  it('refuses shares that do not add up, and a share on only some grades', () => {
    expect(checkGrades([draftOf(GRADE('top', 'Top', 60)), draftOf(GRADE('rest', 'Rest', 30))]).shares).toBe(G.shares);
    expect(checkGrades([draftOf(GRADE('top', 'Top', 60)), draftOf(GRADE('rest', 'Rest', null))]).shares).toBe(G.shares);
  });

  it('refuses a blank name, a name twice in any case, and too few or too many grades', () => {
    const found = checkGrades([draftOf(GRADE('top', 'Top', null)), draftOf(GRADE('rest', 'top', null)), blankDraft(1)]);
    expect(found.labels.get('rest')).toBe(G.labelTwice);
    expect(found.labels.get('new-1')).toBe(G.label);
    expect(checkGrades([draftOf(GRADE('top', 'Top', null))]).count).toBe(G.count);
    expect(checkGrades(Array.from({ length: GRADES_MAX + 1 }, (_, n) => draftOf(GRADE(`g${n}`, `Grade ${n}`, null)))).count).toBe(G.count);
  });
});

describe('the self review form', () => {
  const questions: WsQuestion[] = [
    { id: 'wrote', kind: 'text', text: 'What went well?', required: true },
    { id: 'rate', kind: 'rating', text: 'How was the period?', required: true },
    { id: 'more', kind: 'text', text: 'Anything else?', required: false },
  ];
  const answered: WsAnswer[] = [
    { questionId: 'wrote', rating: null, text: 'Plenty' },
    { questionId: 'rate', rating: 4, text: null },
    { questionId: 'more', rating: null, text: null },
  ];

  it('asks for each required answer and the grade, by the id of the field that lacks it', () => {
    const empty = answered.map((answer) => ({ ...answer, rating: null, text: null }));
    expect(checkSelf(questions, empty, {}, null)).toEqual([
      { fieldId: selfFieldId('wrote'), message: REVIEWS.review.self.required },
      { fieldId: selfFieldId('rate'), message: REVIEWS.review.self.required },
      { fieldId: SELF_GRADE_ID, message: REVIEWS.review.self.gradeRequired },
    ]);
  });

  it('accepts a complete review, an optional answer left empty, and refuses an answer over its limit', () => {
    expect(checkSelf(questions, answered, { wrote: 'Plenty' }, 'meets')).toEqual([]);
    expect(checkSelf(questions, answered, { wrote: 'x'.repeat(ANSWER_MAX + 1) }, 'meets')).toEqual([{ fieldId: selfFieldId('wrote'), message: REVIEWS.review.tooLong(ANSWER_MAX) }]);
  });
});

describe("the manager's assessment form", () => {
  const GOOD = { comments: 'Steady.', grade: 'meets', potential: 'high', promote: false, note: '' } as const;

  it('accepts a complete assessment, with no reason needed unless a promotion is recommended', () => {
    expect(checkManager(GOOD)).toEqual([]);
  });

  it('asks for the comments, a grade and a potential, and for a reason when a promotion is recommended', () => {
    const M = REVIEWS.review.manager;
    expect(checkManager({ comments: ' ', grade: null, potential: null, promote: true, note: '' })).toEqual([
      { fieldId: MANAGER_IDS.comments, message: M.commentsRequired },
      { fieldId: MANAGER_IDS.grade, message: M.gradeRequired },
      { fieldId: MANAGER_IDS.potential, message: M.potentialRequired },
      { fieldId: MANAGER_IDS.note, message: M.promotionNoteRequired },
    ]);
  });

  it('refuses text over the limits, and ignores a reason left over from an unticked promotion', () => {
    expect(checkManager({ ...GOOD, comments: 'x'.repeat(WS_REVIEW_LIMITS.comments + 1) })).toEqual([{ fieldId: MANAGER_IDS.comments, message: REVIEWS.review.tooLong(WS_REVIEW_LIMITS.comments) }]);
    expect(checkManager({ ...GOOD, note: 'x'.repeat(WS_REVIEW_LIMITS.note + 1) })).toEqual([]);
    expect(checkManager({ ...GOOD, promote: true, note: 'x'.repeat(WS_REVIEW_LIMITS.note + 1) })).toEqual([{ fieldId: MANAGER_IDS.note, message: REVIEWS.review.tooLong(WS_REVIEW_LIMITS.note) }]);
  });
});

describe("the period's figures", () => {
  it('writes a value held in thousandths for its unit, in the Indian grouping', () => {
    expect(formatThousandths('number', 12_500)).toBe('12.5');
    expect(formatThousandths('percent', 87_500)).toBe('87.5%');
    expect(formatThousandths('currency', 125_000_000)).toContain('1,25,000');
    expect(formatNumber(1234567)).toBe('12,34,567');
  });
});
