// A request's details in the drawer over the list (`?request=`): its facts, what the signed-in person may do with it
// (answer, decline, close, release, read the results), and for the manager chain the reviewers and their progress.
// The read is the drawer's own, so opening it never reads the lists again. Close, release and decline ask in a confirm
// Dialog over the drawer, the one stack allowed (Confirmations); the drawer keeps only which one is asked for.
import { type WsFeedbackOverview } from '@pms/contracts/api';
import { Drawer } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { FEEDBACK } from '../copy.ts';
import { useRequestDetail } from '../queries.ts';
import { Confirmations } from './Confirmations.tsx';
import { DrawerContent } from './DrawerContent.tsx';
import { type Confirmation, RequestActions } from './RequestActions.tsx';

const isMissing = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');

/** The drawer's title from what the list already holds, so it names itself before the read comes back. */
function titleFrom(overview: WsFeedbackOverview, id: string): string {
  const found = overview.toGive.find((row) => row.requestId === id)?.title ?? overview.aboutMe.find((row) => row.id === id)?.title ?? overview.requested.find((row) => row.id === id)?.title;
  if (found !== undefined) return found;
  const given = overview.given.find((row) => row.id === id);
  return given === undefined ? FEEDBACK.drawer.title : FEEDBACK.status.kind.given;
}

/** The confirm dialog over the drawer, for the request it was asked on: Back to another request never shows it. */
type Confirming = { what: Confirmation; id: string } | null;

export function RequestDrawer({ overview }: { overview: WsFeedbackOverview }): ReactNode {
  const navigate = useNavigate();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('request');
  const compose = useSearchOverlay('new');
  const id = overlay.value;
  const read = useRequestDetail(id);
  const detail = read.data;
  const [confirming, setConfirmingFor] = useState<Confirming>(null);
  // the drawer closed (Back included) or moved to another request: a confirm asked before is forgotten, so reopening
  // the same request never shows it again by itself (state adjusted while rendering, not in an effect)
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setConfirmingFor(null);
  }
  const asking = id !== undefined && confirming !== null && confirming.id === id && compose.value === undefined ? confirming.what : null;
  const setConfirming = (what: Confirmation | null): void => setConfirmingFor(what === null || id === undefined ? null : { what, id });

  const dismiss = (): void => setConfirming(null);

  return (
    <>
      <Drawer
        title={id === undefined ? FEEDBACK.drawer.title : (detail?.title ?? titleFrom(overview, id))}
        tallOnPhone
        isOpen={id !== undefined && compose.value === undefined}
        onOpenChange={overlay.onOpenChange}
        // while the request is read the footer's bar is already there, empty (the buttons arrive into it): the body is as tall loading as loaded
        footer={
          id === undefined || (detail === undefined && read.isError) ? null : detail === undefined ? (
            <></>
          ) : (
            <RequestActions
              detail={detail}
              viewOnly={viewOnly}
              onAsk={setConfirming}
              onOpenResults={() => void navigate({ to: '/feedback/results/$id', params: { id } })}
              onOpenResponse={() => void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, request: undefined, respond: id }) })}
            />
          )
        }
      >
        {id === undefined ? null : <DrawerContent detail={detail} failure={read.isError ? (isMissing(read.error) ? 'missing' : 'failed') : null} onRetry={() => void read.refetch()} />}
      </Drawer>

      <Confirmations requestId={id} asking={asking} detail={detail} onDismiss={dismiss} />
    </>
  );
}
