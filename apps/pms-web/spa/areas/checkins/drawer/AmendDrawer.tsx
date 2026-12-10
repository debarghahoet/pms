// The amend drawer (09 SCR-05 "Author: Amend (reason)"): the shared record's answers again, over the record page, in the address as
// `?amend=<record id>`. Only the author, or the manager a person wrote for (B-08), may amend, and only a shared record: the drawer opens from
// an address, so it asks what the old route's loader asked. It reads the record the page has just read (no second audited read).
import { Drawer, InlineMessage } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '../../../apiClient.ts';
import type { SearchOverlay } from '../../../shared/overlay.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { DrawerNotice, DrawerPending } from '../../_kit/DrawerFrame.tsx';
import { AMEND, EDITOR, WRITE } from '../copy.ts';
import { recordQuery } from '../queries.ts';
import { AmendForm } from './AmendForm.tsx';

function AmendContent({ id, overlay }: { id: string; overlay: SearchOverlay }): ReactNode {
  const { api, session } = useWorkspace();
  const read = useQuery(recordQuery(api, id));
  const record = read.data;
  const me = session.person.id;
  if (read.isError) {
    const refused = read.error instanceof ApiError && read.error.kind === 'rejected';
    return (
      <DrawerNotice label={AMEND.drawerTitle} close={WRITE.close}>
        <InlineMessage variant={refused ? 'info' : 'error'}>{refused ? AMEND.missing : WRITE.failed}</InlineMessage>
      </DrawerNotice>
    );
  }
  if (record === undefined) return <DrawerPending label={AMEND.drawerTitle} reason={WRITE.loading} action={WRITE.submitHeld} hint={EDITOR.submitHint} />;
  const author = record.view === 'full' && (record.author.id === me || record.onBehalfOf?.id === me);
  if (record.view !== 'full' || !author || record.state !== 'submitted') {
    return (
      <DrawerNotice label={AMEND.drawerTitle} close={WRITE.close}>
        <InlineMessage variant="info">{AMEND.missing}</InlineMessage>
      </DrawerNotice>
    );
  }
  return <AmendForm record={record} onCancel={overlay.close} />;
}

export function AmendDrawer({ overlay }: { overlay: SearchOverlay }): ReactNode {
  const id = overlay.value;
  return (
    <Drawer title={AMEND.drawerTitle} size="lg" fill isOpen={id !== undefined} onOpenChange={overlay.onOpenChange}>
      {id === undefined ? null : <AmendContent key={id} id={id} overlay={overlay} />}
    </Drawer>
  );
}
