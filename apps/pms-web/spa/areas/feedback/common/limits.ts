// The limits the contract states only inside its schemas (a written answer, a question's words, a set's size), read
// from there so the forms, their messages and the API never disagree. No imports from the area, so copy.ts can say them.
import { WsAnswer, WsQuestion } from '@pms/contracts/api';

/** A written answer to one question. */
export const ANSWER_MAX = WsAnswer.shape.text.unwrap().maxLength ?? Number.POSITIVE_INFINITY;
/** One question's own words. */
export const QUESTION_MAX = WsQuestion.shape.text.maxLength ?? Number.POSITIVE_INFINITY;
/** A set's size limit, as WsQuestionSet has it (the contract exports no constant to read it from). */
export const QUESTIONS_MAX = 20;
