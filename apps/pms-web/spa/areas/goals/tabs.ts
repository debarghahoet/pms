// The page's tabs, shared by the page and its skeleton. Team is for people who manage someone, and for admins.
import type { TabItem } from '@pms/ui';
import { GOALS } from './copy.ts';

export function tabsFor(manager: boolean): TabItem[] {
  return [
    { id: 'mine', label: GOALS.tabs.mine },
    { id: 'drafts', label: GOALS.tabs.drafts },
    ...(manager ? [{ id: 'team', label: GOALS.tabs.team }] : []),
    { id: 'department', label: GOALS.tabs.department },
    { id: 'company', label: GOALS.tabs.company },
    { id: 'alignment', label: GOALS.tabs.alignment },
  ];
}
