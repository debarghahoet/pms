import type { WsTargetDetail } from '@pms/contracts/api';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../../apiClient.ts';
import { istToday } from '../../../format.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { type DrawerView, drawerView, takesEntries, type TargetsMode } from '../model.ts';
import { detailQuery } from '../queries.ts';

export interface TargetRead {
  /** The target's own read: its target, entries, changes and what the person may do. Undefined until it arrives. */
  readonly detail: WsTargetDetail | undefined;
  /** The read failed and nothing earlier is on the page. */
  readonly failed: boolean;
  /** It failed because the target is gone, or is not the person's to see: trying again will not help. */
  readonly missing: boolean;
  readonly retry: () => void;
  /** The target is active (so it can be edited or archived). */
  readonly active: boolean;
  /** An entry can be added to it today, by this person. */
  readonly enterable: boolean;
  /** What the drawer shows. */
  readonly showing: DrawerView;
}

/** The drawer's own read of the target it shows, and what that allows the person to do with it. */
export function useTargetRead(shownId: string | undefined, mode: TargetsMode | undefined): TargetRead {
  const { api } = useWorkspace();
  const read = useQuery({ ...detailQuery(api, shownId ?? ''), enabled: shownId !== undefined });
  const detail = read.data;
  const target = detail?.target;
  const missing = read.error instanceof ApiError && read.error.kind === 'rejected' && (read.error.code === 'NOT_FOUND' || read.error.code === 'FORBIDDEN');
  const active = target?.state === 'active';
  const enterable = target !== undefined && detail !== undefined && detail.canEnter && takesEntries(target, istToday());
  return {
    detail,
    failed: read.isError && detail === undefined,
    missing,
    retry: () => void read.refetch(),
    active,
    enterable,
    showing: drawerView(mode, { enter: enterable, edit: detail?.canEdit === true && active }),
  };
}
