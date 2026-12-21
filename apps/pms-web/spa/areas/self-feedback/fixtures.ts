// Test only: the fake Worker's answers for self feedback, and the helpers the page, banner and section tests share. People are roles.
import {
  PILOT_KPI_ENDPOINTS,
  PILOT_LEVELS,
  PILOT_SELF_FEEDBACK_ENDPOINTS,
  type PilotKpiView,
  type PilotSelfFeedback,
  type PilotSelfFeedbackAnswers,
  type PilotSelfFeedbackMine,
  type PilotSelfFeedbackPerson,
  type PilotSfQuestionRef,
  type PilotTeam,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, fakeId, on, wsPerson } from '../../testing/fakeWorker.ts';

export const REPORT = wsPerson(2, 'Tech Engineer A', { designation: 'Engineer' });
export const MANAGER = wsPerson(3, 'Tech Manager A');
const ref = (p: { id: string; displayName: string }) => ({ id: p.id, displayName: p.displayName });

/** The company's three questions, as API-380 gives them, and the answers to them as the person types them (by question id). */
export const QUESTIONS: PilotSfQuestionRef[] = [
  { id: fakeId(301), text: 'What went well?' },
  { id: fakeId(302), text: 'What was hard?' },
  { id: fakeId(303), text: 'What do you want to get better at?' },
];
export const ANSWER_TEXTS = ['Shipped the retry service.', 'Alert ownership was unclear.', 'Writing design notes earlier.'];
/** The same, as stored: one entry for each question, with its text at the time. */
export const ANSWERS: PilotSelfFeedbackAnswers = QUESTIONS.map((q, i) => ({ questionId: q.id, question: q.text, answer: ANSWER_TEXTS[i]! }));
/** What the form sends for them. */
export const ANSWER_INPUTS = QUESTIONS.map((q, i) => ({ questionId: q.id, answer: ANSWER_TEXTS[i]! }));

/** A submission by the report; `reply` makes it replied to. */
export function submitted(n: number, patch: Partial<PilotSelfFeedback> = {}): PilotSelfFeedback {
  return {
    id: fakeId(100 + n),
    person: ref(REPORT),
    state: 'submitted',
    requestedBy: ref(MANAGER),
    requestNote: 'Before our next one to one.',
    requestedAt: '2026-12-01T05:30:00.000Z',
    answers: ANSWERS,
    submittedAt: '2026-12-03T05:30:00.000Z',
    reply: null,
    version: 2,
    ...patch,
  };
}

/** A request open for the report. */
export const OPEN: PilotSelfFeedback = {
  id: fakeId(200),
  person: ref(REPORT),
  state: 'requested',
  requestedBy: ref(MANAGER),
  requestNote: 'Quarter end: how is it going?',
  requestedAt: '2026-12-08T05:30:00.000Z',
  answers: null,
  submittedAt: null,
  reply: null,
  version: 1,
};

export const REPLY = { comment: 'Thank you. Alert ownership is yours from Monday.', by: ref(MANAGER), at: '2026-12-04T05:30:00.000Z' };

export const mineAnswer = (mine: Partial<PilotSelfFeedbackMine> = {}) =>
  on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-380'], (): PilotSelfFeedbackMine => ({ open: null, items: [], questions: QUESTIONS, ...mine }));

export const personAnswer = (view: Partial<PilotSelfFeedbackPerson> | (() => Partial<PilotSelfFeedbackPerson>)) =>
  on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-382'], (): PilotSelfFeedbackPerson => ({ person: REPORT, open: null, items: [], canAsk: true, canReply: true, ...(typeof view === 'function' ? view() : view) }));

/** The KPI side's reads, empty and valid, so My KPIs and a report's page open whatever they hold. */
export const kpiAnswers = () => ({
  ...on(PILOT_KPI_ENDPOINTS['API-370'], (): PilotKpiView => emptyKpiView(false)),
  ...on(PILOT_KPI_ENDPOINTS['API-371'], (): PilotKpiView => emptyKpiView(true)),
  ...on(PILOT_KPI_ENDPOINTS['API-377'], (): PilotTeam => ({ today: '2026-12-09', month: '2026-12', people: [] })),
});

function emptyKpiView(forManager: boolean): PilotKpiView {
  return {
    person: forManager ? REPORT : wsPerson(1, 'Sample Person'),
    window: { current: '2026-12', previous: '2026-11' },
    levels: PILOT_LEVELS.map((l) => ({ level: l.level, label: l.label })),
    today: '2026-12-09',
    defaultPeriod: 'monthly',
    defaultCheckin: 'monthly',
    isSelf: !forManager,
    canAssign: forManager,
    canRate: forManager,
    assigned: [],
    own: [],
  };
}

export const posts = (worker: FakeWorker, path: string) => worker.requests.filter((request) => request.init.method === 'POST' && request.url.split('?')[0] === path);

export function useSelfFeedbackTestSetup(): void {
  beforeAll(async () => {
    await Promise.all([import('./pages.tsx'), import('./components/FormDrawer.tsx'), import('./components/TeamTab.tsx')]);
  });
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mountAnnouncer();
  });
  afterEach(() => {
    cleanup();
    toast.clear();
    unmountAnnouncer();
    document.title = '';
    vi.useRealTimers();
  });
}

/** The pilot app at `path`, once the page has stopped being a skeleton. */
export async function openPilot(worker: FakeWorker, path: string) {
  const app = await openApp(path, worker, 'pilot');
  await waitFor(() => expectNoSkeleton());
  return app;
}

function expectNoSkeleton(): void {
  if (document.querySelector('main [aria-busy="true"]') !== null) throw new Error('still loading');
}
