// Who moves where when a person is deactivated, from the server's own dry run (API-401): the plan the write uses. Both confirmations that
// deactivate a person on the pilot (the tree's and People admin's) read it here. Until it arrives the lead is a bar and the list is bars
// (`estimate` of them), the danger button waits, and nothing is worded from a guess; if it cannot be read, the rule is said in words and
// the button works.
import { SkeletonBar, useSkeleton } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { pilotSlashPlanQuery } from '../queries.ts';
import { Moves, MovesSkeleton } from './MovesList.tsx';
import styles from './orgTree.module.css';

export interface DeactivatePlan {
  /** The plan is neither in nor refused: the button waits. */
  waiting: boolean;
  /** The plan could not be read. */
  failed: boolean;
  /** How many reports move (the plan's), or null before it is known. */
  reports: number | null;
  lead: string | null;
  lines: string[];
}

/** Reads the plan for `personId` while `enabled`. `head` is what the tree already knows of the person (a department head), the plan's own count of heads cleared otherwise. */
export function useDeactivatePlan(personId: string | null, enabled: boolean, head = false): DeactivatePlan {
  const { api } = useWorkspace();
  const words = PEOPLE.tree.deactivateConfirm;
  const query = useQuery({ ...pilotSlashPlanQuery(api, personId ?? ''), enabled: enabled && personId !== null });
  const plan = query.data;
  if (plan === undefined) return { waiting: enabled && !query.isError, failed: enabled && query.isError, reports: null, lead: null, lines: [] };
  const moves = plan.items.map((item) => ({ name: item.displayName, to: item.newManagerName }));
  const targets = [...new Set(moves.map((move) => move.to))];
  const only = targets.length === 1 ? targets[0] : undefined;
  const lead =
    moves.length === 0 ? null : only === null ? words.becomeUnassigned(moves.length, head || plan.headsCleared > 0) : only !== undefined ? words.movesUp(moves.length, only) : words.moves(moves.length);
  return { waiting: false, failed: false, reports: moves.length, lead, lines: moves.map((move) => PEOPLE.tree.move(move.name, move.to)) };
}

/** The confirmation's body: the lead and the list, or their bars, or the rule when the plan could not be read. `estimate` sizes the bars. */
export function DeactivatePlanBody({ plan, estimate }: { plan: DeactivatePlan; estimate: number }): ReactNode {
  const region = useSkeleton(plan.waiting && estimate > 0);
  if (plan.waiting) {
    return estimate === 0 ? null : (
      <div className={styles.confirmBody} {...region}>
        <p className={styles.lead}>
          <SkeletonBar width="80%" />
        </p>
        <MovesSkeleton count={estimate} />
      </div>
    );
  }
  if (plan.failed) {
    return (
      <div className={styles.confirmBody}>
        <p className={styles.lead}>{PEOPLE.tree.deactivateConfirm.planFailed}</p>
      </div>
    );
  }
  return (
    <div className={styles.confirmBody}>
      {plan.lead === null ? null : <p className={styles.lead}>{plan.lead}</p>}
      <Moves lines={plan.lines} />
    </div>
  );
}
