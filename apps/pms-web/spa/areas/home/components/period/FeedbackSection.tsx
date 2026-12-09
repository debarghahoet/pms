// "360 feedback": four counters for the period, each opening its list. What the person gave is hidden while an admin
// views as them (the server sends null), and the figure says so in words.
import type { WsHome } from '@pms/contracts/api';
import { Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid, Section } from '../../../../shared/layout.tsx';
import { Kpi } from '../../../_kit/Kpi.tsx';
import { HOME_PAGE } from '../../copy.ts';

const F = HOME_PAGE.feedback;

export interface FeedbackSectionProps {
  data: WsHome['feedback'];
  period: WsHome['period']['key'];
  isManager: boolean;
}

export function FeedbackSection({ data: feedback, period, isManager }: FeedbackSectionProps): ReactNode {
  const vs = HOME_PAGE.period.vs[period];
  return (
    <Section title={F.title} note={F.note}>
      <CardGrid columns={4} dense>
        <Kpi
          label={F.requested}
          value={feedback.requested}
          helper={<Delta value={feedback.requested - feedback.previousRequested} goodDirection="none" period={vs} />}
          // a manager's requests are mostly about their reports (the Requested tab, which only they have); anyone
          // else's are about themself, which the About me tab lists
          href={isManager ? '/feedback?tab=requested' : '/feedback?tab=about'}
          linkText={F.viewRequested}
        />
        <Kpi
          label={F.toGive}
          value={feedback.toGive}
          tone={feedback.toGive > 0 ? 'warning' : 'neutral'}
          helper={F.waiting}
          href="/feedback?tab=give"
          linkText={F.viewToGive}
        />
        <Kpi
          label={F.received}
          value={feedback.received}
          helper={<Delta value={feedback.received - feedback.previousReceived} goodDirection="none" period={vs} />}
          href="/feedback?tab=about"
          linkText={F.viewReceived}
        />
        <Kpi
          label={F.given}
          value={feedback.given}
          helper={
            feedback.given === null || feedback.previousGiven === null ? F.hidden : <Delta value={feedback.given - feedback.previousGiven} goodDirection="none" period={vs} />
          }
          href="/feedback?tab=given"
          linkText={F.viewGiven}
        />
      </CardGrid>
    </Section>
  );
}
