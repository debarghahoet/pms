// The period switch: this month, this quarter or this year, in the address. Shared by the page and its skeleton so the
// tab list is the same box in both. The selected tab moves at once on a press; the figures follow when they are read.
import type { WsHomePeriodKey } from '@pms/contracts/api';
import { Tabs } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { DEFAULT_PERIOD, PERIODS } from '../../route.ts';

const TABS = PERIODS.map((key) => ({ id: key, label: HOME_PAGE.period[key] }));

export function PeriodTabs({ period, children }: { period: WsHomePeriodKey; children: ReactNode }): ReactNode {
  const navigate = useNavigate();
  const [wanted, setWanted] = useState<WsHomePeriodKey | null>(null);
  // the address is the truth again once it has caught up, or has gone elsewhere (Back)
  useEffect(() => setWanted(null), [period]);
  return (
    <Tabs
      tour="home.views"
      aria-label={HOME_PAGE.period.label}
      tabs={TABS}
      selectedKey={wanted ?? period}
      onSelectionChange={(key) => {
        const next = key as WsHomePeriodKey;
        if (next === (wanted ?? period)) return;
        setWanted(next);
        void navigate({ href: next === DEFAULT_PERIOD ? '/home' : `/home?period=${next}` });
      }}
    >
      {children}
    </Tabs>
  );
}
