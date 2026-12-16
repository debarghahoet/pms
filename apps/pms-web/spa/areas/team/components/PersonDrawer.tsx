// One person's summary, in a drawer tied to the address (`?person=`): who they are, their four figures for the quarter, the next 1:1 with the
// signed-in person, the last check-in, where their review is and what needs a look, then one way on: their page. Every field is in the
// team's row, so the drawer needs no second read and nothing moves when it opens. Figures, dates and statuses only.
import { attentionKinds, type WsTeamMember } from '@pms/contracts/api';
import { Drawer, Icon, SummaryList } from '@pms/ui';
import { type ReactNode, useRef } from 'react';
import { formatDate } from '../../../format.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { TEAM } from '../copy.ts';
import { attentionText, roleLine, whenText } from '../model.ts';
import { personHref } from '../route.ts';
import { NavButton } from './NavButton.tsx';
import styles from './team.module.css';

const D = TEAM.drawer;

export interface PersonDrawerProps {
  /** The person the address names, when they are on the team; none keeps the drawer shut. */
  member: WsTeamMember | undefined;
  onOpenChange: (isOpen: boolean) => void;
  /** The quarter shown, for the link to their page (`undefined` is the current one). */
  period: string | undefined;
  today: string;
  /** Whether the quarter shown is the running one; when not, what needs attention (today's) says it is today's. */
  current?: boolean;
}

/** The kinds of attention a person has, as words: the contract's one rule (`attentionKinds`), in its order, as the list and Home read it. */
const attentionLines = (member: WsTeamMember): string[] => attentionKinds(member.attention).map(attentionText);

export function PersonDrawer({ member, onOpenChange, period, today, current = true }: PersonDrawerProps): ReactNode {
  // the last person shown stays while the drawer slides out
  const last = useRef<WsTeamMember | undefined>(undefined);
  if (member !== undefined) last.current = member;
  const shown = member ?? last.current;
  if (shown === undefined) return null;
  const role = roleLine(shown.person);
  const percent = (value: number | null): string | null => (value === null ? null : `${value}%`);
  const lines = attentionLines(shown);
  return (
    <Drawer
      title={shown.person.displayName}
      description={role === '' ? D.noRole : role}
      isOpen={member !== undefined}
      onOpenChange={onOpenChange}
      footer={
        <NavButton variant="primary" href={personHref(shown.person.id, period)}>
          {D.open}
          <Icon name="arrow-up-right" />
        </NavButton>
      }
    >
      <div className={styles.drawerBody}>
        <SummaryList
          emptyValue={D.nothing}
          items={[
            { term: TEAM.kpi.progress, value: percent(shown.goalProgress) },
            { term: TEAM.kpi.achievement, value: percent(shown.targetAchievement) },
            { term: TEAM.kpi.held, value: String(shown.oneOnOnesHeld) },
            { term: TEAM.kpi.feedbackReceived, value: String(shown.feedbackReceived) },
          ]}
        />
        <SummaryList
          emptyValue={D.nothing}
          items={[
            { term: D.next, value: shown.nextOneOnOneOn === null ? null : whenText(shown.nextOneOnOneOn, today) },
            { term: D.lastCheckin, value: shown.lastCheckinOn === null ? null : formatDate(shown.lastCheckinOn, { dense: true, today }) },
            { term: D.review, value: shown.reviewStage === null ? null : <StateChip kind="personReview" state={shown.reviewStage}>{TEAM.people.stage[shown.reviewStage]}</StateChip> },
            { term: current ? D.attention : D.attentionToday, value: lines.length === 0 ? D.attentionNone : lines.join(' · ') },
          ]}
        />
      </div>
    </Drawer>
  );
}
