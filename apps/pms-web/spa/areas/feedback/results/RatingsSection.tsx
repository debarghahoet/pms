// Each rating question as a bar per relationship group, out of 5, in one card of the chart row's height: the questions scroll inside
// it. A bar has its value in words, and a group with too few answers is named as withheld, never drawn.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { BarChart, type BarDatum, Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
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
    <DashRow height="chart" columns="1">
      <Card as="section" fixed padding="sm" className="motion-rise" icon="chart" heading={FEEDBACK.results.ratings.title} info={FEEDBACK.results.ratings.note}>
        <ul className={styles.questions} role="list">
          {data.ratings.map((rating) => {
            const label = data.questions.find((entry) => entry.id === rating.questionId)?.text ?? rating.questionId;
            return (
              <li key={rating.questionId} className={styles.question}>
                <p className={styles.questionText}>{label}</p>
                <BarChart
                  label={FEEDBACK.results.chartLabel(label)}
                  data={barsOf(rating)}
                  max={5}
                  {...(rating.overall.average === null ? {} : { summary: FEEDBACK.results.chartSummary(ONE_DECIMAL.format(rating.overall.average / 1000)) })}
                />
              </li>
            );
          })}
        </ul>
      </Card>
    </DashRow>
  );
}
