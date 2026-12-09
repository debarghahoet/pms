// @vitest-environment happy-dom
import {
  WS_FEEDBACK_REQUEST_STATE,
  WS_FEEDBACK_REVIEWER_STATE,
  WS_INVITATION_SEND_STATE,
  WS_KEY_RESULT_STATE,
  WS_MEETING_STATE,
  WS_OBJECTIVE_APPROVAL_STATE,
  WS_OBJECTIVE_STATE,
  WS_PEOPLE_STATE,
  WS_PERFORMANCE_BAND,
  WS_PROGRESS_STATUS,
  WS_REVIEW_CYCLE_STATE,
  WS_REVIEW_NEXT,
  WS_TARGET_PACE,
  WS_TARGET_STATE,
} from '@pms/contracts/api';
import { FAMILY_GLYPH, STATE_FAMILIES } from '@pms/ui';
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { GOALS } from '../../areas/goals/copy.ts';
import { StateChip } from './StateChip.tsx';
import { STATE_TONE, type StateKind, stateTone } from './stateTone.ts';

afterEach(cleanup);

// every state of every contract list, by the kind of state it is (the map's types stop a new value being forgotten; this checks what is there)
const ENUMS: Readonly<Partial<Record<StateKind, readonly string[]>>> = {
  goalStage: WS_OBJECTIVE_APPROVAL_STATE,
  goalState: WS_OBJECTIVE_STATE,
  progress: WS_PROGRESS_STATUS,
  keyResult: WS_KEY_RESULT_STATE,
  target: WS_TARGET_STATE,
  targetPace: WS_TARGET_PACE,
  meeting: WS_MEETING_STATE,
  feedbackRequest: WS_FEEDBACK_REQUEST_STATE,
  feedbackReviewer: WS_FEEDBACK_REVIEWER_STATE,
  reviewCycle: WS_REVIEW_CYCLE_STATE,
  reviewNext: WS_REVIEW_NEXT,
  gradeBand: WS_PERFORMANCE_BAND,
  person: WS_PEOPLE_STATE,
  invitation: WS_INVITATION_SEND_STATE,
};

describe('stateTone', () => {
  it.each(Object.entries(ENUMS))('gives every %s state a family, and every family a glyph', (kind, states) => {
    const tones = STATE_TONE[kind as StateKind] as Readonly<Record<string, string>>;
    for (const state of states ?? []) {
      expect(STATE_FAMILIES, `${kind}.${state}`).toContain(tones[state]);
      expect(FAMILY_GLYPH[tones[state] as keyof typeof FAMILY_GLYPH], `${kind}.${state}`).toBeTruthy();
    }
    // nothing in the map that the contract does not have, apart from the states the screens work out (they are named in the map)
    expect(Object.keys(tones).filter((key) => !(states ?? []).includes(key)).every((key) => /^(overdue|entry_due|not_started|action_\w+)$/.test(key))).toBe(true);
  });

  it('covers every kind of state with a family from the six', () => {
    for (const kind of Object.keys(STATE_TONE) as StateKind[]) {
      for (const family of Object.values(STATE_TONE[kind] as Readonly<Record<string, string>>)) expect(STATE_FAMILIES).toContain(family);
    }
  });

  it('keeps "Waiting for approval", "Approved", "Returned" and "Draft" in four different families', () => {
    const families = [
      stateTone('goalStage', 'submitted'),
      stateTone('goalStage', 'approved'),
      stateTone('goalStage', 'returned'),
      stateTone('goalStage', 'draft'),
    ];
    expect(families).toEqual(['waiting', 'good', 'attention', 'idle']);
    expect(new Set(families).size).toBe(4);
    expect(GOALS.states.submitted).toBe('Waiting for approval');
  });

  it('draws each family\'s own shape and marks its family on the chip, and a screen names only the kind and the state', () => {
    for (const [state, family] of [['submitted', 'waiting'], ['approved', 'good'], ['returned', 'attention'], ['draft', 'idle']] as const) {
      render(h(StateChip as never, { kind: 'goalStage', state, children: state }));
      const chip = document.querySelector<HTMLElement>('[data-component="status-chip"]')!;
      expect(chip.dataset['family']).toBe(family);
      expect(chip.firstElementChild?.getAttribute('data-icon')).toBe(FAMILY_GLYPH[family]);
      cleanup();
    }
  });

  it('puts the states of the same meaning in the same family across the product', () => {
    expect(stateTone('progress', 'on_track')).toBe(stateTone('targetPace', 'on_pace'));
    expect(stateTone('progress', 'at_risk')).toBe(stateTone('targetPace', 'behind'));
    expect(stateTone('progress', 'off_track')).toBe(stateTone('targetPace', 'overdue'));
    expect(stateTone('feedbackReviewer', 'submitted')).toBe(stateTone('reviewCycle', 'published'));
    expect(stateTone('reviewCycle', 'calibration')).toBe(stateTone('person', 'invited'));
  });
});
