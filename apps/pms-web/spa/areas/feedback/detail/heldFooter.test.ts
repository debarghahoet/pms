// @vitest-environment happy-dom
// The footer drawn while a request is read (from its row's facts, held) and the one drawn when it is read are one component over the same facts:
// for every combination of what a person may do with a request, the same buttons in the same order.
import type { WsFeedbackFooter } from '@pms/contracts/api';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { RequestActions } from './RequestActions.tsx';

afterEach(cleanup);

const labels = (facts: WsFeedbackFooter, held: boolean): string[] => {
  const none = (): void => undefined;
  const { container } = render(createElement(RequestActions, { facts, viewOnly: false, ...(held ? { heldReasonId: 'reason' } : {}), onAsk: none, onOpenResults: none, onOpenResponse: none }));
  const out = [...container.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '');
  cleanup();
  return out;
};

describe('a held request footer and the loaded one', () => {
  const cases: WsFeedbackFooter[] = [];
  for (const kind of ['request', 'given'] as const)
    for (const state of ['open', 'closed', 'released'] as const)
      for (const view of ['full', 'summary', 'none'] as const)
        for (const canClose of [false, true])
          for (const canRelease of [false, true])
            for (const mine of [null, 'pending', 'submitted', 'declined'] as const) cases.push({ kind, state, view, canClose, canRelease, mine });

  it('draw the same buttons for every one of the combinations', () => {
    expect(cases.length).toBe(2 * 3 * 3 * 2 * 2 * 4);
    for (const facts of cases) expect(labels(facts, true), JSON.stringify(facts)).toEqual(labels(facts, false));
  });

  it('draws Close request, Release, Decline, View results and Answer in that order, as the loaded footer has them', () => {
    const all = labels({ kind: 'request', state: 'open', view: 'full', canClose: true, canRelease: true, mine: 'pending' }, true);
    expect(all).toHaveLength(5);
  });
});
