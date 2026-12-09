// The getting-started card: a compact header (how far the person is, the tour, "Hide this list") over the steps, which
// are open while nothing is ticked and folded away once something is, so the page is not given over to a list that has
// started to be done. The steps are a list (or a tab per audience). Presentational: the lists, what the actions do and
// the view-only state are given. Never a modal and never forced.
import type { WsHomeChecklist, WsHomeChecklistAudience } from '@pms/contracts/api';
import { Button, Card, Tabs } from '@pms/ui';
import { type ReactNode, type Ref, useId, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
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
  /** On "Hide this list", so focus can come back to it when a list returns. */
  hideRef?: Ref<HTMLButtonElement>;
}

export function ChecklistCard({ lists, hasTour, onTour, onHide, viewOnly, hideRef }: ChecklistCardProps): ReactNode {
  const [picked, setPicked] = useState<WsHomeChecklistAudience>(lists[0]?.audience ?? 'everyone');
  const steps = lists.flatMap((list) => list.steps);
  const done = steps.filter((step) => step.done).length;
  // open for a first visit, folded once anything is ticked; the person's own press decides after that
  const [open, setOpen] = useState(done === 0);
  const bodyId = useId();
  const shown = lists.find((list) => list.audience === picked) ?? lists[0];
  if (shown === undefined) return null;
  return (
    <Card
      as="section"
      padding="sm"
      className="motion-rise"
      heading={G.title}
      description={G.progress(done, steps.length)}
      actions={
        <>
          <Button variant="quiet" aria-expanded={open} aria-controls={bodyId} aria-label={open ? G.fold : G.unfold} onPress={() => setOpen(!open)}>
            {G.stepsShort}
          </Button>
          {hasTour(shown.audience) ? (
            <Button variant="quiet" aria-label={G.tour} onPress={() => onTour(shown.audience)}>
              {G.tourShort}
            </Button>
          ) : null}
          <Button variant="quiet" aria-label={G.hide} {...viewOnlyProps(viewOnly)} {...(hideRef === undefined ? {} : { ref: hideRef })} onPress={() => onHide(shown.audience)}>
            {G.hideShort}
          </Button>
        </>
      }
    >
      {open ? (
        <div id={bodyId}>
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
        </div>
      ) : null}
    </Card>
  );
}
