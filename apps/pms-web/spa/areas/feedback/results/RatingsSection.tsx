// Each rating question as a bar per relationship group, out of 5. A bar has its value in words, and a group with too
// few answers is named as withheld, never drawn.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { BarChart, type BarDatum, Card, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid, Section } from '../../../shared/layout.tsx';
import { FEEDBACK } from '../copy.ts';
import styles from './results.module.css';

const ONE_DECIMAL = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function barsOf(rating: WsFeedbackResults['ratings'][number]): BarDatum[] {
  return rating.groups.map((group) => ({
    label: FEEDBACK.relationshipGroup[group.relationship],
    value: group.average === null ? 0 : group.average / 1000,
    valueText: group.withheld ? FEEDBACK.results.chartWithheld : group.average === null ? FEEDBACK.results.chartNone : FEEDBACK.results.chartValue(ONE_DECIMAL.format(group.average / 1000), group.count ?? 0),
    ...(group.withheld ? { tone: 'neutral' as const } : {}),
  }));
}

export function RatingsSection({ data }: { data: WsFeedbackResults }): ReactNode {
  return (
    <Section title={FEEDBACK.results.ratings.title} note={FEEDBACK.results.ratings.note}>
      <CardGrid columns={2} as="list">
        {data.ratings.map((rating) => {
          const label = data.questions.find((entry) => entry.id === rating.questionId)?.text ?? rating.questionId;
          return (
            <li key={rating.questionId} className={cx('motion-rise', styles.item)}>
              <Card heading={label} headingLevel={3}>
                <BarChart
                  label={FEEDBACK.results.chartLabel(label)}
                  data={barsOf(rating)}
                  max={5}
                  {...(rating.overall.average === null ? {} : { summary: FEEDBACK.results.chartSummary(ONE_DECIMAL.format(rating.overall.average / 1000)) })}
                />
              </Card>
            </li>
          );
        })}
      </CardGrid>
    </Section>
  );
}
