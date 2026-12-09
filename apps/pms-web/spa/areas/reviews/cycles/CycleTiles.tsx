// The latest cycle's figures: people in it and how many self reviews, assessments and final grades are done. Each opens the
// cycle's drawer.
import { KpiStrip, Toolbar } from '@pms/ui';
import type { WsReviewCycleSummary } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { Muted } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';

const T = REVIEWS.cycles.tiles;

export function CycleTiles({ cycle, href }: { cycle: WsReviewCycleSummary; href: string }): ReactNode {
  const { counts } = cycle;
  const figures = [
    [T.people, counts.total, null],
    [T.self, counts.selfSubmitted, counts.total],
    [T.manager, counts.managerSubmitted, counts.total],
    [T.graded, counts.graded, counts.total],
  ] as const;
  // the cycle's stage is the table's; each figure is "37 of 41" and nothing under it says the same again. The figures are of one
  // cycle and nothing else on the tab says which (the table lists them all), so the name stays: as the row above the strip, where the
  // other tabs say which cycle, never as a heading, since a strip is not a card.
  return (
    <>
      <Toolbar aria-label={T.label(cycle.name)} start={<Muted>{T.label(cycle.name)}</Muted>} />
      <KpiStrip>
        {figures.map(([label, value, total]) => (
          <Kpi
            key={label}
            label={label}
            value={value}
            {...(total === null ? {} : { unit: T.ofTotal(total) })}
            tone={countTone('neutral', value)}
            helper=""

            href={href}
            linkText={T.open}
          />
        ))}
      </KpiStrip>
    </>
  );
}
