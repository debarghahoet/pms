// Getting started: a short list of first steps for each audience, ticked off from what the person has really done
// (computed by the server from the workspace's own records), with the progress shown as "2 of 5". It hides once
// complete or hidden by the person, which the server remembers (API-331). Never a modal and never forced.
import { WS_HOME_ENDPOINTS, type WsHomeChecklist, type WsHomeChecklistAudience } from '@pms/contracts/api';
import { Button, Card, Icon, Link, ProgressBar, StatusChip, Tabs, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useWrite } from '../../shared/write.ts';
import { useTour } from '../../shared/tour/index.ts';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { STEP_HREF } from './model.ts';

const G = HOME_PAGE.gettingStarted;

/** The one write of this card: hide a list, or bring it back. Optimistic: the list is gone at once, and back if refused. */
export function useChecklistVisibility(): {
  hidden: ReadonlySet<WsHomeChecklistAudience>;
  set: (audience: WsHomeChecklistAudience, dismissed: boolean) => void;
} {
  const [hidden, setHidden] = useState<ReadonlySet<WsHomeChecklistAudience>>(new Set());
  const write = useWrite(
    (api, body: { audience: WsHomeChecklistAudience; dismissed: boolean }, idempotencyKey) =>
      api.request(WS_HOME_ENDPOINTS['API-331'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      onDone: (done) => {
        toast.success(done.dismissed ? G.hiddenToast : G.shownToast);
      },
    },
  );
  return {
    hidden,
    set: (audience, dismissed) => {
      setHidden((prev) => new Set(dismissed ? [...prev, audience] : [...prev].filter((a) => a !== audience)));
      write.mutate(
        { audience, dismissed },
        {
          onError: () => {
            setHidden((prev) => new Set(dismissed ? [...prev].filter((a) => a !== audience) : [...prev, audience]));
            toast.error(G.failed);
          },
        },
      );
    },
  };
}

function Steps({ list }: { list: WsHomeChecklist }): ReactNode {
  const done = list.steps.filter((step) => step.done).length;
  return (
    <div className={styles.cardBody}>
      <ProgressBar label={G.progressLabel} value={(done * 100) / list.steps.length} valueText={G.progress(done, list.steps.length)} />
      <ul className={styles.steps} role="list">
        {list.steps.map((step) => (
          <li key={step.id} className={styles.step}>
            <span className={styles.tick} data-done={step.done} aria-hidden="true">
              {step.done ? <Icon name="check" size="sm" /> : null}
            </span>
            <span className={styles.stepWords}>
              <span className={styles.rowTitle}>{G.step[step.id].title}</span>
              <span className={styles.rowDetail}>
                {step.progress !== null && step.progress.total > 0 ? `${G.step[step.id].hint} ${G.stepProgress(step.progress.done, step.progress.total)}` : G.step[step.id].hint}
              </span>
            </span>
            <span className={styles.stepAction}>
              {step.done ? (
                <StatusChip tone="positive" icon="check">
                  {G.done}
                </StatusChip>
              ) : (
                <Link variant="standalone" goTo href={STEP_HREF[step.id]}>
                  {G.step[step.id].action}
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface GettingStartedProps {
  /** The lists still to show: not done, not hidden. At least one. */
  lists: readonly WsHomeChecklist[];
  onHide: (audience: WsHomeChecklistAudience) => void;
}

export function GettingStarted({ lists, onHide }: GettingStartedProps): ReactNode {
  const first = lists[0]?.audience ?? 'everyone';
  const [picked, setPicked] = useState<WsHomeChecklistAudience>(first);
  const shown = lists.find((list) => list.audience === picked) ?? lists[0];
  const { tours, start } = useTour();
  if (shown === undefined) return null;
  const canTour = tours.some((tour) => tour.id === shown.audience);
  return (
    <Card
      as="section"
      className="motion-rise"
      heading={G.title}
      description={G.note}
      actions={
        <>
          {canTour ? (
            <Button variant="quiet" onPress={() => start(shown.audience)}>
              {G.tour}
            </Button>
          ) : null}
          <Button variant="quiet" onPress={() => onHide(shown.audience)}>
            {G.hide}
          </Button>
        </>
      }
    >
      {lists.length === 1 ? (
        <Steps list={shown} />
      ) : (
        <Tabs
          aria-label={G.tabsLabel}
          tabs={lists.map((list) => ({ id: list.audience, label: G.audience[list.audience] }))}
          selectedKey={shown.audience}
          onSelectionChange={(key) => setPicked(key as WsHomeChecklistAudience)}
        >
          <Steps list={shown} />
        </Tabs>
      )}
    </Card>
  );
}
