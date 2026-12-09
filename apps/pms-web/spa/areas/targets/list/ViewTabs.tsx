import { Tabs } from '@pms/ui';
import type { ReactNode } from 'react';
import { TARGETS } from '../copy.ts';
import { targetsHref, type TargetsView } from '../model.ts';

/** My targets and Team targets: tabs for a manager, whose two views are two addresses; everyone else has the one view, without tabs. */
export function ViewTabs({ manager, view, children }: { manager: boolean; view: TargetsView; children: ReactNode }): ReactNode {
  if (!manager) return children;
  return (
    <Tabs
      aria-label={TARGETS.tabs.label}
      selectedKey={view}
      tabs={[
        { id: 'mine', label: TARGETS.tabs.mine, href: targetsHref({}, {}) },
        { id: 'team', label: TARGETS.tabs.team, href: targetsHref({}, { view: 'team' }) },
      ]}
    >
      {children}
    </Tabs>
  );
}
