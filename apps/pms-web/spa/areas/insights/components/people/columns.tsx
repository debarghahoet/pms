import type { WsInsightsPerson } from '@pms/contracts/api';
import { type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../../format.ts';
import { INSIGHTS } from '../../copy.ts';
import { compactCount as count, countOrDash, shareOrOutOf } from '../../format.ts';
import { Muted } from '../Muted.tsx';
import { feedbackWords } from './feedbackWords.ts';
import { type PeopleColumnId, PEOPLE_COLUMN_SPECS } from './columnSpecs.ts';
import { PersonCell } from './PersonCell.tsx';
import styles from './people.module.css';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const num = (text: string): ReactNode => <span className={styles.numbers}>{text}</span>;

/** What each column shows for a person. */
const CELLS: Record<PeopleColumnId, (row: WsInsightsPerson) => ReactNode> = {
  person: (row) => <PersonCell person={row.person} compact />,
  goals: (row) => num(count(row.goals)),
  updated: (row) => num(count(row.goals - row.goalsStale)),
  offTrack: (row) => num(count(row.goalsOffTrack)),
  atRisk: (row) => num(count(row.goalsAtRisk)),
  aligned: (row) => num(shareOrOutOf(row.alignedPercent, row.goals)),
  target: (row) => num(countOrDash(row.targetAchievement, INSIGHTS.tiles.percent)),
  lastOneOnOne: (row) => num(row.lastOneOnOneOn === null ? INSIGHTS.people.never : formatDate(row.lastOneOnOneOn, { dense: true })),
  // none given and none received is no figure, not "0 / 0" (ui-standards, a figure over nothing)
  feedback: (row) => num(row.feedbackGiven === 0 && row.feedbackReceived === 0 ? INSIGHTS.figures.dash : feedbackWords(count(row.feedbackGiven), count(row.feedbackReceived))),
  review: (row) =>
    row.reviewStage === null ? <Muted>{INSIGHTS.people.noReview}</Muted> : <StateChip kind="personReview" state={row.reviewStage}>{INSIGHTS.reviews.stageShort[row.reviewStage]}</StateChip>,
};

export const PEOPLE_COLUMNS: readonly DataTableColumn<WsInsightsPerson>[] = PEOPLE_COLUMN_SPECS.map((spec) => ({
  ...spec,
  cell: CELLS[spec.id],
  ...(spec.id === 'feedback' ? { title: (row: WsInsightsPerson) => INSIGHTS.people.feedbackTitle(row.feedbackGiven, row.feedbackReceived) } : {}),
}));
