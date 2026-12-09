import type { WsTargetChange } from '@pms/contracts/api';
import { Timeline } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { Muted } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { Block } from './Block.tsx';

/** What changed on the target, and who changed it, newest first. */
export function ChangesSection({ changes }: { changes: readonly WsTargetChange[] }): ReactNode {
  return (
    <Block title={TARGETS.details.changes}>
      <Timeline
        label={TARGETS.details.changesLabel}
        entries={changes.map((change) => ({
          id: change.id,
          title: change.summary,
          meta: TARGETS.details.changeMeta(change.actor?.displayName ?? '', formatDateTime(change.createdAt)),
        }))}
        empty={<Muted>{TARGETS.details.changesEmpty}</Muted>}
      />
    </Block>
  );
}
