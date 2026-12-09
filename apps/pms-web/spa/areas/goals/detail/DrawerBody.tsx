// What fills the goal drawer's body: the skeleton while the goal is read, the reason when it could not be, a form when one
// is open, and otherwise the details. The forms are a chunk of their own, drawn in the skeleton's box while they arrive.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { type ReactNode, Suspense } from 'react';
import { Details, type DetailsProps } from './Details.tsx';
import { DrawerSkeleton, MissingOrFailed } from './DrawerStates.tsx';
import { DrawerForm } from './lazyForm.ts';
import type { Mode } from './mode.ts';
import type { FormProps } from '../forms/shared.ts';

export interface DrawerBodyProps extends Pick<DetailsProps, 'onHop' | 'onAlign' | 'keyResults'>, FormProps {
  /** The read of the goal: its failure, and how to try again. */
  read: { isError: boolean; error: unknown; refetch: () => unknown };
  /** The goal, or null until it is read. */
  detail: WsOkrObjectiveDetail | null;
  mode: Mode;
}

export function DrawerBody({ read, detail, mode, onHop, onAlign, keyResults, onDone, onPending }: DrawerBodyProps): ReactNode {
  if (read.isError) return <MissingOrFailed error={read.error} onRetry={() => void read.refetch()} />;
  if (detail === null) return <DrawerSkeleton />;
  if (mode.kind === 'view') return <Details detail={detail} onHop={onHop} onAlign={onAlign} keyResults={keyResults} />;
  return (
    <Suspense fallback={<DrawerSkeleton />}>
      <DrawerForm mode={mode} detail={detail} onDone={onDone} onPending={onPending} />
    </Suspense>
  );
}
