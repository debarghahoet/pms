// A request's details in the drawer over the list (`?request=`): its facts, what the signed-in person may do with it
// (answer, decline, close, release, read the results), and for the manager chain the reviewers and their progress.
// The read is the drawer's own, so opening it never reads the lists again. Close, release and decline ask in a confirm
// Dialog over the drawer, the one stack allowed (Confirmations); the drawer keeps only which one is asked for.
import { type WsFeedbackFooter, type WsFeedbackOverview } from '@pms/contracts/api';
import { Drawer } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { FEEDBACK } from '../copy.ts';
import { useRequestDetail } from '../queries.ts';
import { Confirmations } from './Confirmations.tsx';
import { DrawerContent } from './DrawerContent.tsx';
import { type Confirmation, factsOf, RequestActions } from './RequestActions.tsx';

const isMissing = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');

/** The drawer's title from what the list already holds, so it names itself before the read comes back. */
function titleFrom(overview: WsFeedbackOverview, id: string): string {
  const found = overview.toGive.find((row) => row.requestId === id)?.title ?? overview.aboutMe.find((row) => row.id === id)?.title ?? overview.requested.find((row) => row.id === id)?.title;
  if (found !== undefined) return found;
  const given = overview.given.find((row) => row.id === id);
  return given === undefined ? FEEDBACK.drawer.title : FEEDBACK.status.kind.given;
}

/** What the footer is made of for a request, from its row in the lists (every row that opens a request carries it), before the request itself is read. */
function footerFrom(overview: WsFeedbackOverview, id: string): WsFeedbackFooter | undefined {
  return (
    overview.toGive.find((row) => row.requestId === id)?.footer ??
    overview.aboutMe.find((row) => row.id === id)?.footer ??
    overview.requested.find((row) => row.id === id)?.footer ??
    overview.given.find((row) => row.id === id)?.footer
  );
}

/** A request nothing is known of: no button. */
const NONE: WsFeedbackFooter = { kind: 'request', state: 'open', view: 'none', canClose: false, canRelease: false, mine: null };

/** The confirm dialog over the drawer, for the request it was asked on: Back to another request never shows it. */
type Confirming = { what: Confirmation; id: string } | null;

export function RequestDrawer({ overview }: { overview: WsFeedbackOverview }): ReactNode {
  const navigate = useNavigate();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('request');
  const compose = useSearchOverlay('new');
  const id = overlay.value;
  const read = useRequestDetail(id);
  const heldReasonId = useId();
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
        // while the request is read the footer is drawn from its row in the lists, its buttons held where they will be: the same footer, so nothing
        // moves or arrives when the request does (without a row, which an address for a request beyond the lists' rows is, the bar is held empty)
        footer={
          id === undefined ? null : (
            <RequestActions
              facts={detail === undefined ? (footerFrom(overview, id) ?? NONE) : factsOf(detail)}
              viewOnly={viewOnly}
              {...(detail === undefined ? { heldReasonId } : {})}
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
