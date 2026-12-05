// Public interface of the form module (08 §2.1). Other code imports only this file.
export {
  type ActionItemsQuestion,
  actionItemsQuestion,
  type AnswerIssue,
  type AnswerIssueCode,
  checkAnswers,
  type Completeness,
  readAnswers,
  type StoredConcern,
  storeAnswers,
} from './answers.ts';
