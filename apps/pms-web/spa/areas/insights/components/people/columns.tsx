import type { WsInsightsPerson } from '@pms/contracts/api';
import { type DataTableColumn, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../../format.ts';
import { INSIGHTS } from '../../copy.ts';
import { count, countOrDash } from '../../format.ts';
import { Muted } from '../Muted.tsx';
import { type PeopleColumnId, PEOPLE_COLUMN_SPECS } from './columnSpecs.ts';
import { PersonCell } from './PersonCell.tsx';
import styles from './people.module.css';
import { STAGE_TONE } from './stage.ts';

const num = (text: string): ReactNode => <span className={styles.numbers}>{text}</span>;

/** What each column shows for a person. */
const CELLS: Record<PeopleColumnId, (row: WsInsightsPerson) => ReactNode> = {
  person: (row) => <PersonCell person={row.person} />,
  goals: (row) => num(count(row.goals)),
  updated: (row) => num(count(row.goals - row.goalsStale)),
  offTrack: (row) => num(count(row.goalsOffTrack)),
  atRisk: (row) => num(count(row.goalsAtRisk)),
  aligned: (row) => num(countOrDash(row.alignedPercent, INSIGHTS.tiles.percent)),
  target: (row) => num(countOrDash(row.targetAchievement, INSIGHTS.tiles.percent)),
  lastOneOnOne: (row) => num(row.lastOneOnOneOn === null ? INSIGHTS.people.never : formatDate(row.lastOneOnOneOn, { dense: true })),
  feedback: (row) => num(INSIGHTS.people.feedbackPair(count(row.feedbackGiven), count(row.feedbackReceived))),
  review: (row) =>
    row.reviewStage === null ? <Muted>{INSIGHTS.people.noReview}</Muted> : <StatusChip tone={STAGE_TONE[row.reviewStage]}>{INSIGHTS.reviews.stageShort[row.reviewStage]}</StatusChip>,
};

export const PEOPLE_COLUMNS: readonly DataTableColumn<WsInsightsPerson>[] = PEOPLE_COLUMN_SPECS.map((spec) => ({ ...spec, cell: CELLS[spec.id] }));
