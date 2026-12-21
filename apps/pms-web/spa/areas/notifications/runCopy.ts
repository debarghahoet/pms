// The words of "Run reminders now" (API-411; admins, never in production). In a file of its own, imported only by the component that is folded away from
// production's build, so none of these sentences ships there (the production build has no such button).
import { plural } from '../../shared/counts.ts';

export const RUN_REMINDERS = {
  heading: 'Reminders',
  button: 'Run reminders now',
  running: 'Running…',
  result: (made: number, settled: number, emailed: number): string => `${plural(made, 'reminder', 'reminders')} made, ${settled} cleared, ${plural(emailed, 'email', 'emails')} handled`,
  failed: "Reminders couldn't be run.",
} as const;
