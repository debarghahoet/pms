// The period: a calendar quarter, in the address, as the kit's PeriodPicker ("‹ Q4 2026 ›", a searchable menu grouped by year, a
// "Current" shortcut). Shared by the page and its skeleton so it is the same box in both: the skeleton gives no periods and no
// label, and the box keeps its width. The current quarter is the address with no `period`, so the default is never in it.
import { PeriodPicker } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { homeHref } from '../../route.ts';

export interface PeriodControlProps {
  /** The chosen quarter's key; the empty string while it is not known (the skeleton at the default quarter). */
  period: string;
  /** The quarters to offer, oldest first, ending at the current one; none in the skeleton. */
  periods: readonly string[];
  /** The quarter that holds today: the "Current" shortcut goes to it, and it is left out of the address. */
  current?: string | undefined;
}

const P = HOME_PAGE.period;

export function PeriodControl({ period, periods, current }: PeriodControlProps): ReactNode {
  const navigate = useNavigate();
  // a quarter that is no option's (an address typed by hand) still shows as itself, and can be left by the arrows
  const keys = period === '' || periods.length === 0 || periods.includes(period) ? periods : [...periods, period].sort();
  return (
    <PeriodPicker
      tour="home.views"
      aria-label={P.quarter}
      value={period}
      onChange={(key) => void navigate({ href: homeHref(key === current ? undefined : key) })}
      periods={keys.map((key) => ({ key, label: P.name(key), year: key.slice(0, 4) }))}
      current={current}
      valueLabel={period === '' ? '' : P.name(period)}
      labels={P.picker}
    />
  );
}
