// What needs a manager's look on goals, in words. The count is `WsTeamAttentionCounts.goalsAtRisk`: the goals of the quarter, not closed, that are at risk
// OR off track (modules/workspace/team/build.ts counts both, and the contract's one rule `attentionKinds` reads it). Its words name both, so a goal that is
// off track on the person's page is never called "at risk" in the drawer, the list or Home. One place for the words of that count, used by My team's drawer,
// its attention list and Home's team figure.
import { plural } from '../counts.ts';

/** The label of the figure over many people: "Goals at risk or off track". */
export const GOALS_NEEDING_LOOK_LABEL = 'Goals at risk or off track';

/** One person's count in a line: "1 goal at risk or off track", "3 goals at risk or off track". */
export const goalsNeedingLook = (n: number): string => `${plural(n, 'goal', 'goals')} at risk or off track`;
