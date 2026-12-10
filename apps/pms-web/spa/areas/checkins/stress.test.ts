// @vitest-environment happy-dom
// The shared check-in with long text (ui-standards, "Scale: design for any number"): a pointer of 280 characters and a 60-character
// version line. Layout itself is measured in a browser (the lane's capture script); what a unit test can hold is the structure that
// keeps it: every card of the record is a fixed-height card in a row of the dashboard grid, so long text scrolls inside it and no
// card grows.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, PEOPLE, checkinWorker, submittedRecord } from '../../testing/checkins.ts';
import { ACKNOWLEDGE, RECORD, VERSIONS } from './copy.ts';

beforeAll(async () => {
  await Promise.all([import('./record/RecordPage.tsx')]);
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

describe('The shared check-in with long text', () => {
  it('draws its answers, its acknowledgement and its versions each in a fixed-height card of a dashboard row', async () => {
    const record = submittedRecord();
    await openApp(`/check-ins/${IDS.record}`, checkinWorker({ viewer: PEOPLE.subject, record }));
    await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
    for (const name of [RECORD.heading, ACKNOWLEDGE.heading, VERSIONS.heading]) {
      const card = screen.getByRole('region', { name });
      expect(card.hasAttribute('data-fixed'), name).toBe(true);
      expect(card.closest('[data-height]'), name).not.toBeNull();
    }
    expect(within(screen.getByRole('group', { name: RECORD.summary })).getByText(RECORD.held)).toBeTruthy();
  });
});
