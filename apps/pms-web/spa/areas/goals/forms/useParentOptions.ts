// The picker's choices, read: the quarter's goals (the list every goal may align to) and where the caller sits, which the
// groups are measured from. Both are the reads the page already made, so a cache serves them.
import type { WsOkrLevel } from '@pms/contracts/api';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { contextQuery, listQuery } from '../queries.ts';
import { type ParentChoice, parentChoices, type Whereabouts } from './parentChoices.ts';

const NOWHERE: Whereabouts = { departmentId: null, managerIds: [] };

/** The goals a goal of `level` in `period` may be aligned to (none for a company goal, which has no parent), without `selfId` and its aligned goals. */
export function useParentOptions(period: string, level: WsOkrLevel, selfId: string | undefined, keep?: { id: string; title: string; level: WsOkrLevel } | null): { choices: ParentChoice[]; loading: boolean } {
  const { api } = useWorkspace();
  const read = useQuery({ ...listQuery(api, { view: 'all', period }), enabled: level !== 'company' });
  const context = useQuery(contextQuery(api));
  const me = context.data?.me ?? NOWHERE;
  const items = read.data?.items;
  const choices = useMemo(() => (items === undefined ? [] : parentChoices(items, { selfId, me, keep: keep ?? null })), [items, selfId, me, keep?.id]);
  return { choices, loading: read.isPending && level !== 'company' };
}
