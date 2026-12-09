// The period switch: this month, this quarter or this year, in the address, as the kit's segmented control. Shared by the page and
// its skeleton so it is the same box in both. The chosen option moves at once on a press; the figures follow when they are read.
import type { WsHomePeriodKey } from '@pms/contracts/api';
import { SegmentedControl } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { DEFAULT_PERIOD, PERIODS } from '../../route.ts';

const OPTIONS = PERIODS.map((key) => ({ id: key, label: HOME_PAGE.period[key] }));

export function PeriodControl({ period }: { period: WsHomePeriodKey }): ReactNode {
  const navigate = useNavigate();
  const [wanted, setWanted] = useState<WsHomePeriodKey | null>(null);
  // the address is the truth again once it has caught up, or has gone elsewhere (Back)
  useEffect(() => setWanted(null), [period]);
  return (
    <SegmentedControl
      tour="home.views"
      aria-label={HOME_PAGE.period.label}
      options={OPTIONS}
      value={wanted ?? period}
      onChange={(key) => {
        const next = key as WsHomePeriodKey;
        setWanted(next);
        void navigate({ href: next === DEFAULT_PERIOD ? '/home' : `/home?period=${next}` });
      }}
    />
  );
}
