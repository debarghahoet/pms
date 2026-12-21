// The pilot's email wording (P12): the subject and lines for each kind in the singular and plural, the deadline, the links, and that
// nothing but counts, periods, dates and the app's address can reach a message. Synthetic values only.
import { describe, expect, it } from 'vitest';
import { dateLabel, PilotReminderEntry, PilotReminderParams, reminderEmail, selfFeedbackEmail } from './emailTemplate.ts';

const ORIGIN = 'https://app.synthetic.example/';

describe('the reminders email', () => {
  it.each([
    [{ kind: 'rating_due', count: 3, periodId: '2026-11', dueOn: '2026-12-31' }, 'You have 3 KPIs to rate for November 2026', 'Rate 3 KPIs for November 2026 by 31 December 2026.'],
    [{ kind: 'rating_due', count: 1, periodId: '2026-Q3', dueOn: '2026-10-31' }, 'You have 1 KPI to rate for Q3 2026', 'Rate 1 KPI for Q3 2026 by 31 October 2026.'],
    [{ kind: 'rating_last_call', count: 2, periodId: '2026', dueOn: '2027-01-31' }, 'Last call: 2 KPIs to rate for 2026', 'Last call: rate 2 KPIs for 2026 by 31 January 2027.'],
    [{ kind: 'checkin_due', count: 4, month: '2026-11', dueOn: '2026-12-31' }, 'You have 4 KPIs to check in on for November 2026', 'Check in on 4 KPIs for November 2026 by 31 December 2026.'],
    [{ kind: 'checkin_last_call', count: 1, month: '2026-12' }, 'Last call: 1 KPI to check in on for December 2026', 'Last call: check in on 1 KPI for December 2026.'],
  ] as const)('says one %j in words', (entry, subject, line) => {
    const mail = reminderEmail([entry], ORIGIN);
    expect(mail.subject).toBe(subject);
    expect(mail.text).toContain(line);
    expect(mail.html).toContain(line);
    expect(mail.html).toContain('<title>' + subject);
  });

  it('links each screen the reminders open once, to the app address with no doubled slash', () => {
    const mail = reminderEmail(
      [
        { kind: 'rating_due', count: 1, periodId: '2026-11' },
        { kind: 'rating_last_call', count: 1, periodId: '2026-10' },
        { kind: 'checkin_due', count: 1, month: '2026-11' },
      ],
      ORIGIN,
    );
    expect(mail.subject).toBe('You have 3 reminders in the performance workspace');
    expect(mail.text.match(/Open My team: https:\/\/app\.synthetic\.example\/team/g)).toHaveLength(1);
    expect(mail.text).toContain('Open My KPIs: https://app.synthetic.example/kpis');
    expect(mail.html.match(/href="https:\/\/app\.synthetic\.example\/team"/g)).toHaveLength(1);
  });

  it('has no link, and says where to look, when the address of the app is not known', () => {
    const mail = reminderEmail([{ kind: 'checkin_due', count: 2, month: '2026-11' }], '');
    expect(mail.text).toContain('Sign in to the workspace to see them.');
    expect(mail.html).not.toContain('href=');
  });
});

describe('the self feedback email', () => {
  it('asks, with no name and no note, and links to the screen', () => {
    const mail = selfFeedbackEmail(ORIGIN);
    expect(mail.subject).toBe("You've been asked for self feedback");
    expect(mail.text).toContain('Open Self feedback: https://app.synthetic.example/self-feedback');
    expect(mail.html).toContain('href="https://app.synthetic.example/self-feedback"');
  });
});

describe('what a message may hold', () => {
  it('reads params that are numbers, periods, months and dates, and refuses anything else', () => {
    expect(PilotReminderEntry.safeParse({ kind: 'rating_due', count: 1, periodId: '2026-11', dueOn: '2026-12-31' }).success).toBe(true);
    for (const bad of [{ kind: 'rating_due', count: 1, title: 'x' }, { kind: 'self_feedback_asked', count: 1 }, { kind: 'rating_due', count: 1, periodId: 'November' }, { kind: 'rating_due', count: -1 }]) {
      expect(PilotReminderEntry.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    expect(PilotReminderParams.safeParse({ date: '2026-12-09', items: [] }).success).toBe(false);
  });

  it('draws dates in words', () => {
    expect(dateLabel('2026-12-31')).toBe('31 December 2026');
    expect(dateLabel('2027-02-01')).toBe('1 February 2027');
  });
});
