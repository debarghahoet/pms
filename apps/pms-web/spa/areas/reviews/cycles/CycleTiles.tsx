// The latest cycle's figures: people in it and how many self reviews, assessments and final grades are done. Each opens the
// cycle's drawer.
import { KpiStrip } from '@pms/ui';
import type { WsReviewCycleSummary } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { StageChip } from '../components/chips.tsx';
import { REVIEWS } from '../copy.ts';
import { percentOf } from '../model.ts';

const T = REVIEWS.cycles.tiles;

export function CycleTiles({ cycle, href }: { cycle: WsReviewCycleSummary; href: string }): ReactNode {
  const { counts } = cycle;
  const figures = [
    [T.people, counts.total, null],
    [T.self, counts.selfSubmitted, counts.total],
    [T.manager, counts.managerSubmitted, counts.total],
    [T.graded, counts.graded, counts.total],
  ] as const;
  return (
    <Section title={T.label(cycle.name)} note={<StageChip state={cycle.state} />}>
      <KpiStrip>
        {figures.map(([label, value, total]) => (
          <Kpi
            key={label}
            label={label}
            value={value}
            {...(total === null ? {} : { unit: T.ofTotal(total), meter: { value: percentOf(value, total), label } })}
            helper={total === null ? T.scope : T.share(percentOf(value, total))}
            href={href}
            linkText={T.open}
          />
        ))}
      </KpiStrip>
    </Section>
  );
}
