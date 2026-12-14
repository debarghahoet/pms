// The write drawer (SCR-04): a draft check-in written over the page that offered it, My tasks or Home's attention list, in the address
// as `?write=<record id>`. The URL opens it, Back closes it, and closing it saves a changed draft at once (FormShell). The same frame holds
// the loading state, the form and the messages, so nothing moves as the draft arrives (../../_kit/DrawerFrame.tsx).
import { Drawer, InlineMessage } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { ApiError } from '../../../apiClient.ts';
import type { SearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { STEP_SHEET } from '../../_kit/StepBody.tsx';
import { DrawerNotice, DrawerPending } from '../../_kit/DrawerFrame.tsx';
import { EDITOR, WRITE } from '../copy.ts';
import { showNext } from '../queries.ts';
import { WriteForm } from './WriteForm.tsx';
import { useArrivalRecord } from './useArrival.ts';

/** A read that was refused (not there, or not the person's) says "can't be opened"; one that failed to arrive says so and may be retried. */
const refused = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected';

function WriteContent({ id, leave }: { id: string; leave: () => void }): ReactNode {
  const { session, queryClient } = useWorkspace();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const read = useArrivalRecord(id, !viewOnly);
  const record = read.data;
  // a draft that was shared meanwhile (another tab) is the record now: the drawer leaves for it
  const shared = record?.state === 'submitted';
  useEffect(() => {
    if (record === undefined || !shared) return;
    showNext(queryClient, record); // the record page shows what the drawer just read
    void router.navigate({ to: '/check-ins/$recordId', params: { recordId: id }, replace: true });
  }, [record, shared, id, router, queryClient]);

  const pending = <DrawerPending label={WRITE.title} reason={WRITE.loading} action={EDITOR.submit('')} steps={EDITOR.steps} end={EDITOR.discard} hint={EDITOR.submitHint} status />;
  if (viewOnly) {
    return (
      <DrawerNotice label={WRITE.title} close={WRITE.close} status>
        <InlineMessage variant="info">{WRITE.viewOnly}</InlineMessage>
      </DrawerNotice>
    );
  }
  if (read.isError) {
    return (
      <DrawerNotice label={WRITE.title} close={WRITE.close} status>
        <InlineMessage variant={refused(read.error) ? 'info' : 'error'}>{refused(read.error) ? WRITE.missing : WRITE.failed}</InlineMessage>
      </DrawerNotice>
    );
  }
  if (record === undefined || shared) return pending;
  // a draft is its author's alone (AZ-55 a): the drawer opens from an address, so it asks again what the record's loader asks
  if (record.view !== 'full' || record.state !== 'draft' || record.author.id !== session.person.id) {
    return (
      <DrawerNotice label={WRITE.title} close={WRITE.close} status>
        <InlineMessage variant="info">{WRITE.missing}</InlineMessage>
      </DrawerNotice>
    );
  }
  const shareDone = (done: { id: string }): void => void router.navigate({ to: '/check-ins/$recordId', params: { recordId: done.id }, replace: true });
  return <WriteForm record={record} onShared={shareDone} onDiscarded={leave} />;
}

export function WriteDrawer({ overlay }: { overlay: SearchOverlay }): ReactNode {
  const router = useRouter();
  const id = overlay.value;
  // closing leaves the list behind as it was, read again: a task that was just started (or discarded) is not what it showed
  const leave = (): void => {
    overlay.close();
    void router.invalidate();
  };
  return (
    <Drawer title={WRITE.title} size="lg" fill className={STEP_SHEET} isOpen={id !== undefined} onOpenChange={(open) => !open && leave()}>
      {id === undefined ? null : <WriteContent key={id} id={id} leave={leave} />}
    </Drawer>
  );
}
