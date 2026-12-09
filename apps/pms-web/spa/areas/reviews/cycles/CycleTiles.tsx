// The latest cycle's figures: people in it and how many self reviews, assessments and final grades are done. Each opens the
// cycle's drawer.
import type { WsReviewCycleSummary } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid, Section } from '../../../shared/layout.tsx';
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
      <CardGrid columns={4} dense>
        {figures.map(([label, value, total]) => (
          <Kpi
            key={label}
            label={label}
            value={value}
            {...(total === null ? {} : { unit: T.ofTotal(total), meter: { value: percentOf(value, total), label } })}
            helper={total === null ? T.people : T.share(percentOf(value, total))}
            href={href}
            linkText={T.open}
          />
        ))}
      </CardGrid>
    </Section>
  );
}
