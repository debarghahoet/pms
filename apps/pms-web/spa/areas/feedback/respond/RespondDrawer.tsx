// The response drawer: a reviewer answers a feedback request over the Feedback page, in the address as `?respond=<request id>`. The URL
// opens it, Back closes it. Every state the old response page had is here: not a reviewer, closed (their last answers, read only), view
// only, or a form to fill in. One frame holds the loading state, the form and the messages, so nothing moves as the request arrives
// (../../_kit/DrawerFrame.tsx). Under view-as it is not a form at all: what the viewed person wrote is never shown.
import type { WsFeedbackDetail, WsFeedbackToGive } from '@pms/contracts/api';
import { Drawer, InlineMessage } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import type { SearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { DrawerNotice, DrawerPending } from '../../_kit/DrawerFrame.tsx';
import { AnswerList } from '../common/AnswerList.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { useRequestDetail, useToGiveRow } from '../queries.ts';
import type { Draft } from './answers.ts';
import { type HeldFooter, heldFooterOf } from './formShape.ts';
import { ResponseForm } from './ResponseForm.tsx';

const T = FEEDBACK.respond;
const isMissing = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');

/** The states that are not a form: one message and Close. */
function Said({ children }: { children: ReactNode }): ReactNode {
  return (
    <DrawerNotice label={T.titleLoading} close={T.close}>
      {children}
    </DrawerNotice>
  );
}

function Closed({ detail, mine }: { detail: WsFeedbackDetail; mine: NonNullable<WsFeedbackDetail['mine']> }): ReactNode {
  return (
    <Said>
      <InlineMessage variant="info">{`${T.closed.title}. ${T.closed.body}`}</InlineMessage>
      {mine.answers.length === 0 ? <p className={text.muted}>{T.noAnswers}</p> : <AnswerList questions={detail.questions} answers={mine.answers} />}
    </Said>
  );
}

/** The loading state, over the footer the loaded drawer will have: a form's (in parts or whole, send or update, with Decline or not) or Close alone. */
function Pending({ footer }: { footer: HeldFooter }): ReactNode {
  if (footer.kind === 'notice') return <DrawerPending label={T.titleLoading} reason={T.loading} close={T.close} />;
  return (
    <DrawerPending
      label={T.titleLoading}
      reason={T.loading}
      action={footer.update ? T.update : T.submit}
      {...(footer.steps ? { steps: T.steps } : {})}
      {...(footer.decline ? { end: T.decline } : {})}
      hint={T.hint}
    />
  );
}

/** What a reviewer typed and has not sent: kept by the drawer's owner, which outlives a close, until it is sent. */
interface Typed {
  id: string;
  draft: Draft;
}

function RespondContent({ read, row, typed, onTyped }: { read: ReturnType<typeof useRequestDetail>; row: WsFeedbackToGive | undefined; typed: Draft | null; onTyped: (draft: Draft | null) => void }): ReactNode {
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  // the form starts from the request as the server holds it as the drawer opens, once: a later read (the window gaining focus) must not
  // replace what the person has typed, and a cached copy from before an earlier answer is not what they start from
  const [opened, setOpened] = useState<WsFeedbackDetail | null>(null);
  if (opened === null && read.data !== undefined && !read.isFetching) setOpened(read.data);
  const toGive = (): void => {
    onTyped(null); // sent or declined: nothing is left to keep
    void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, tab: 'give' as const, request: undefined, respond: undefined }), replace: true });
  };

  if (viewOnly) return <Said><InlineMessage variant="info">{T.viewOnly}</InlineMessage></Said>;
  if (read.isError && opened === null) return <Said><InlineMessage variant={isMissing(read.error) ? 'info' : 'error'}>{isMissing(read.error) ? FEEDBACK.drawer.missing : T.failed}</InlineMessage></Said>;
  // the held footer is the one the request will have, from its row in the lists (its questions, whether it is answered or declined, closed): so
  // nothing moves when the request arrives. A request with no row is never guessed at: the drawer opens only once it has loaded (RespondDrawer).
  if (opened === null) return row === undefined ? null : <Pending footer={heldFooterOf(row)} />;
  const mine = opened.mine;
  if (mine === null) return <Said><InlineMessage variant="info">{`${T.notReviewer.title}. ${T.notReviewer.body}`}</InlineMessage></Said>;
  if (mine.withheld) return <Said><InlineMessage variant="info">{T.viewOnly}</InlineMessage></Said>;
  if (opened.state !== 'open') return <Closed detail={opened} mine={mine} />;
  return <ResponseForm detail={opened} mine={mine} onDone={toGive} typed={typed} onTyped={onTyped} />;
}

/**
 * The drawer opens at once for a request whose row is in the lists already read (it holds that row's footer while the request loads), and
 * for any address once the request has loaded or been refused. A request beyond the list's first rows has no row, and what its footer is
 * (in parts or whole, send or update, Decline or none) is known only from the request itself, so the drawer waits for it and opens with
 * that footer from its first frame, as the People drawer does for a person opened by an address.
 */
export function RespondDrawer({ overlay }: { overlay: SearchOverlay }): ReactNode {
  const id = overlay.value;
  const viewOnly = useViewOnly();
  const read = useRequestDetail(viewOnly ? undefined : id);
  const row = useToGiveRow(id ?? '');
  // closing the drawer (Escape, the scrim, Back) unmounts the form, so what was typed is kept here, for that request, until it is sent
  const [typed, setTyped] = useState<Typed | null>(null);
  // the request the drawer has opened for: once it is open it stays so, whatever the lists do after (an answer re-reads them, and the row may go)
  const [openedFor, setOpenedFor] = useState<string | undefined>(undefined);
  const ready = id !== undefined && (viewOnly || row !== undefined || read.isError || (read.data !== undefined && !read.isFetching));
  if (ready && openedFor !== id) setOpenedFor(id);
  else if (id === undefined && openedFor !== undefined) setOpenedFor(undefined);
  const open = id !== undefined && openedFor === id;
  return (
    <Drawer title={T.titleLoading} size="lg" fill tallOnPhone isOpen={open} onOpenChange={overlay.onOpenChange}>
      {open ? <RespondContent key={id} read={read} row={row} typed={typed?.id === id ? typed.draft : null} onTyped={(draft) => setTyped(draft === null ? null : { id, draft })} /> : null}
    </Drawer>
  );
}
