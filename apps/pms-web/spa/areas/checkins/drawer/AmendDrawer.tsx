// The amend drawer (09 SCR-05 "Author: Amend (reason)"): the shared record's answers again, over the record page, in the address as
// `?amend=<record id>`. Only the author, or the manager a person wrote for (B-08), may amend, and only a shared record: the drawer opens from
// an address, so it asks what the old route's loader asked. It reads the record the page has just read (no second audited read).
import { Drawer, InlineMessage } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import type { SearchOverlay } from '../../../shared/overlay.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { STEP_SHEET } from '../../_kit/StepBody.tsx';
import { DrawerNotice, DrawerPending } from '../../_kit/DrawerFrame.tsx';
import { AMEND, EDITOR, WRITE } from '../copy.ts';
import { recordQuery } from '../queries.ts';
import { AmendForm, type AmendTyped } from './AmendForm.tsx';

/** What was typed in an amend of one version of one record. */
interface Kept extends AmendTyped {
  id: string;
  version: number;
}

interface ContentProps {
  id: string;
  overlay: SearchOverlay;
  kept: Kept | null;
  onKept: (kept: Kept | null) => void;
}

function AmendContent({ id, overlay, kept, onKept }: ContentProps): ReactNode {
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
  if (record === undefined) return <DrawerPending label={AMEND.drawerTitle} reason={WRITE.loading} action={AMEND.submit('')} steps={EDITOR.steps} hint={EDITOR.submitHint} />;
  const author = record.view === 'full' && (record.author.id === me || record.onBehalfOf?.id === me);
  if (record.view !== 'full' || !author || record.state !== 'submitted') {
    return (
      <DrawerNotice label={AMEND.drawerTitle} close={WRITE.close}>
        <InlineMessage variant="info">{AMEND.missing}</InlineMessage>
      </DrawerNotice>
    );
  }
  const typed = kept !== null && kept.id === id && kept.version === record.version ? kept : null;
  return <AmendForm record={record} onCancel={overlay.close} typed={typed} onTyped={(next) => onKept(next === null ? null : { ...next, id, version: record.version })} />;
}

export function AmendDrawer({ overlay }: { overlay: SearchOverlay }): ReactNode {
  const id = overlay.value;
  // closing the drawer (Escape, the scrim, Cancel, Back) unmounts the form, so what was typed is kept here until the amend is sent
  const [kept, setKept] = useState<Kept | null>(null);
  return (
    <Drawer title={AMEND.drawerTitle} size="lg" fill className={STEP_SHEET} isOpen={id !== undefined} onOpenChange={overlay.onOpenChange}>
      {id === undefined ? null : <AmendContent key={id} id={id} overlay={overlay} kept={kept} onKept={setKept} />}
    </Drawer>
  );
}
