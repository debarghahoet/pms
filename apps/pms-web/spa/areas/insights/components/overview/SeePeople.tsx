import { Link } from '@pms/ui';
import type { ReactNode } from 'react';
import type { InsightsFigure } from '../../copy.ts';
import { type InsightsSearch, insightsHref } from '../../search.ts';

export interface SeePeopleProps {
  figure: InsightsFigure;
  search: InsightsSearch;
  /** Names the link for a screen reader where its words alone repeat (six lines share "See people"). */
  label?: string;
  children: ReactNode;
}

/** The link that opens the people behind a figure: the same page with `?figure=`, so the drawer has an address. */
export function SeePeople({ figure, search, label, children }: SeePeopleProps): ReactNode {
  return (
    <Link variant="standalone" href={insightsHref(search, { figure, person: undefined })} {...(label === undefined ? {} : { 'aria-label': label })}>
      {children}
    </Link>
  );
}
