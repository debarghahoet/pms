// The questions a review cycle asks, copied into the cycle when it is made (`ws_review_cycle.questions_json`). Short on
// purpose: what went well, what was hard, and where the person wants to grow. Ids are stable; the answers refer to them.
import type { WsQuestionSet } from '@pms/contracts/api';

export const REVIEW_QUESTIONS: WsQuestionSet = [
  { id: 'achievements', kind: 'text', text: 'What are you most proud of achieving in this period? Give one or two examples.', required: true },
  { id: 'challenges', kind: 'text', text: 'What was hard in this period, and what did you learn from it?', required: true },
  { id: 'growth', kind: 'text', text: 'Where do you want to grow next, and what would help you get there?', required: false },
];
