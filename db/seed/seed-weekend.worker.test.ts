// The seed on a Sunday (13 December 2026), when the day itself is not a working day: every 1:1 and every due date still falls on a weekday,
// and the same holds as on any other day of the range: see range-checks.ts.
import { describeSeedOn } from './range-checks.ts';

describeSeedOn('2026-12-13');
