// The getting-started card: a header (title and an overflow menu holding the tour and "Hide this list") over the steps. The card is a
// panel row high (rule 3.3) and never folds, because folding would change its height: a person who does not want the list dismisses it,
// and what does not fit scrolls inside. The steps are a list (or a tab per audience). Presentational: the lists, what the actions do and
// the view-only state are given. Never a modal and never forced.
import type { WsHomeChecklist, WsHomeChecklistAudience } from '@pms/contracts/api';
import { Card, Tabs } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { VIEW_AS } from '../../../../shared/viewAs/index.ts';
import { DashRow } from '../../../_kit/dash.tsx';
import { ChecklistSteps } from './ChecklistSteps.tsx';

const G = HOME_PAGE.gettingStarted;

export interface ChecklistCardProps {
  /** The lists still to show: not done, not hidden. At least one. */
  lists: readonly WsHomeChecklist[];
  /** Whether a guided tour exists for this audience's list. */
  hasTour: (audience: WsHomeChecklistAudience) => boolean;
  onTour: (audience: WsHomeChecklistAudience) => void;
  onHide: (audience: WsHomeChecklistAudience) => void;
  /** Hiding is a write: disabled, with the reason, while an admin views as someone. */
  viewOnly: boolean;
}

export function ChecklistCard({ lists, hasTour, onTour, onHide, viewOnly }: ChecklistCardProps): ReactNode {
  const [picked, setPicked] = useState<WsHomeChecklistAudience>(lists[0]?.audience ?? 'everyone');
  const shown = lists.find((list) => list.audience === picked) ?? lists[0];
  if (shown === undefined) return null;
  return (
    <DashRow height="panel" columns="1">
      <Card
        as="section"
        fixed
        padding="sm"
        className="motion-rise"
        heading={G.title}
        more={{
          label: G.more,
          items: [
            ...(hasTour(shown.audience) ? [{ id: 'tour', label: G.tour, onAction: () => onTour(shown.audience) }] : []),
            { id: 'hide', label: G.hide, ...(viewOnly ? { disabledReason: VIEW_AS.viewOnly } : { onAction: () => onHide(shown.audience) }) },
          ],
        }}
      >
        {lists.length === 1 ? (
          <ChecklistSteps list={shown} />
        ) : (
          <Tabs
            aria-label={G.tabsLabel}
            tabs={lists.map((list) => ({ id: list.audience, label: G.audience[list.audience] }))}
            selectedKey={shown.audience}
            onSelectionChange={(key) => setPicked(key as WsHomeChecklistAudience)}
          >
            <ChecklistSteps list={shown} />
          </Tabs>
        )}
      </Card>
    </DashRow>
  );
}
