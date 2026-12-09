// The review page's read-only parts: what was written (the self review, the assessment), the final result, and the
// period's context beside it: goals, targets, 360 feedback and earlier grades. Nothing here writes.
import type { WsGrade, WsReviewDetail } from '@pms/contracts/api';
import { Card, PlainText, ProgressBar, type ProgressTone, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, formatDateTime, istToday } from '../../format.ts';
import { REVIEWS } from './copy.ts';
import { bandOf, labelOf } from './model.ts';
import { GradeChip } from './parts.tsx';
import styles from './reviews.module.css';

const R = REVIEWS.review;
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** A value in thousandths written for its unit, en-IN: 125000 rupees is "₹1,25,000". */
export function formatThousandths(unit: 'number' | 'currency' | 'percent', thousandths: number): string {
  const value = thousandths / 1000;
  return unit === 'currency' ? rupees.format(value) : unit === 'percent' ? `${number.format(value)}%` : number.format(value);
}

const STATUS_TONE: Record<'on_track' | 'at_risk' | 'off_track', { chip: StatusTone; bar: ProgressTone }> = {
  on_track: { chip: 'positive', bar: 'positive' },
  at_risk: { chip: 'warning', bar: 'warning' },
  off_track: { chip: 'danger', bar: 'danger' },
};

/** One question and what was answered, as read-only text. */
export function Answer({ question, text }: { question: string; text: string | null }): ReactNode {
  return (
    <div className={styles.answer}>
      <p className={styles.question}>{question}</p>
      <PlainText text={text ?? ''} empty={REVIEWS.none} />
    </div>
  );
}

export function SelfView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { self, cycle } = detail;
  if (self === null) return <p className={styles.note}>{R.self.notSent}</p>;
  return (
    <div className={styles.stack}>
      <p className={styles.muted}>{self.submittedAt === null ? R.self.draftNote : R.self.sentOn(formatDateTime(self.submittedAt))}</p>
      {cycle.questions.map((question) => {
        const answer = self.answers.find((a) => a.questionId === question.id);
        return <Answer key={question.id} question={question.text} text={question.kind === 'rating' ? (answer?.rating == null ? null : `${answer.rating} / 5`) : (answer?.text ?? null)} />;
      })}
      <div className={styles.answer}>
        <p className={styles.question}>{R.self.suggested}</p>
        <GradeChip label={labelOf(cycle.gradeScale, self.suggestedGrade)} band={bandOf(cycle.gradeScale, self.suggestedGrade)} />
      </div>
    </div>
  );
}

export function ManagerView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { assessment, cycle } = detail;
  if (assessment === null) return <p className={styles.note}>{R.manager.notWritten}</p>;
  return (
    <div className={styles.stack}>
      <p className={styles.muted}>{assessment.submittedAt === null ? R.manager.draftNote : R.manager.submittedOn(formatDateTime(assessment.submittedAt))}</p>
      <PlainText text={assessment.comments} empty={REVIEWS.none} />
      {detail.proposedGrade === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.manager.grade}</p>
          <GradeChip label={labelOf(cycle.gradeScale, detail.proposedGrade)} band={bandOf(cycle.gradeScale, detail.proposedGrade)} />
        </div>
      )}
      {detail.proposedPotential === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.manager.potential}</p>
          <span>{REVIEWS.potential[detail.proposedPotential]}</span>
        </div>
      )}
      {detail.promotion === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.manager.promotion}</p>
          <div className={styles.tight}>
            <StatusChip tone={detail.promotion.recommended ? 'info' : 'neutral'}>{detail.promotion.recommended ? R.manager.recommended : R.manager.notRecommended}</StatusChip>
            {detail.promotion.recommended && detail.promotion.note !== '' ? <PlainText text={detail.promotion.note} /> : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** The final grade, potential and note: for the manager chain and admins, and for the person once published. */
export function ResultView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const scale: readonly WsGrade[] = detail.cycle.gradeScale;
  return (
    <div className={styles.stack}>
      <div className={styles.answer}>
        <p className={styles.question}>{detail.viewer.self ? R.result.yours : R.result.finalGrade}</p>
        {detail.finalGrade === null ? <span className={styles.muted}>{REVIEWS.noGrade}</span> : <GradeChip label={labelOf(scale, detail.finalGrade)} band={bandOf(scale, detail.finalGrade)} />}
        {detail.finalGrade !== null ? <p className={styles.muted}>{scale.find((g) => g.key === detail.finalGrade)?.description}</p> : null}
      </div>
      {detail.finalPotential === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.result.finalPotential}</p>
          <span>{REVIEWS.potential[detail.finalPotential]}</span>
        </div>
      )}
      {detail.calibrationNote === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.result.calibrationNote}</p>
          <PlainText text={detail.calibrationNote} />
        </div>
      )}
      {detail.acknowledgedAt === null ? null : (
        <div className={styles.answer}>
          <p className={styles.question}>{R.result.acknowledge.on(formatDateTime(detail.acknowledgedAt))}</p>
          {detail.acknowledgementNote === null ? null : <PlainText text={detail.acknowledgementNote} />}
        </div>
      )}
    </div>
  );
}

/** The period's figures beside the review: goals, targets, 360 feedback and earlier grades. */
export function ContextAside({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { goals, targets, feedback } = detail.context;
  const today = istToday();
  const C = R.context;
  return (
    <>
      <Card headingLevel={2} heading={C.goals.heading} description={goals.averageProgress === null ? undefined : C.goals.average}>
        {goals.objectives.length === 0 ? (
          <p className={styles.note}>{C.goals.none}</p>
        ) : (
          <ul className={styles.list} role="list">
            {goals.averageProgress === null ? null : (
              <li>
                <ProgressBar label={C.goals.average} hideLabel value={goals.averageProgress} />
              </li>
            )}
            {goals.objectives.map((goal) => (
              <li key={goal.id} className={styles.figure}>
                <div className={styles.figureHead}>
                  <span className={styles.name}>{goal.title}</span>
                  <StatusChip tone={STATUS_TONE[goal.status].chip}>{C.status[goal.status]}</StatusChip>
                </div>
                <ProgressBar label={goal.title} hideLabel size="sm" tone={STATUS_TONE[goal.status].bar} value={goal.progress} />
                <span className={styles.muted}>{`${C.goals.weight(goal.weight)} · ${C.goals.keyResults(goal.keyResultCount)}`}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card headingLevel={2} heading={C.targets.heading}>
        {targets.length === 0 ? (
          <p className={styles.note}>{C.targets.none}</p>
        ) : (
          <ul className={styles.list} role="list">
            {targets.map((target) => (
              <li key={target.id} className={styles.figure}>
                <div className={styles.figureHead}>
                  <span className={styles.name}>{target.metricName}</span>
                  <span className={styles.muted}>{target.periodLabel}</span>
                </div>
                <ProgressBar label={target.metricName} hideLabel size="sm" value={Math.min(100, target.achievementPercent)} valueText={`${target.achievementPercent}%`} />
                <span className={styles.muted}>
                  {target.actualValue === null ? C.targets.noEntries : `${formatThousandths(target.unit, target.actualValue)} ${C.targets.of(formatThousandths(target.unit, target.targetValue))}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card headingLevel={2} heading={C.feedback.heading}>
        {feedback === null ? (
          <p className={styles.note}>{C.feedback.none}</p>
        ) : (
          <div className={styles.stack}>
            <p className={styles.muted}>{C.feedback.summary(feedback.responses, feedback.requests)}</p>
            {feedback.averageRating === null ? null : (
              <div className={styles.figure}>
                <span className={styles.big}>{number.format(feedback.averageRating / 1000)}</span>
                <span className={styles.muted}>{`${C.feedback.average}, ${C.feedback.outOf}`}</span>
              </div>
            )}
            <ul className={styles.list} role="list">
              {feedback.byQuestion.map((q) => (
                <li key={q.text} className={styles.figure}>
                  <span>{q.text}</span>
                  <ProgressBar label={q.text} hideLabel size="sm" value={(q.average / 5000) * 100} valueText={number.format(q.average / 1000)} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      <Card headingLevel={2} heading={C.history.heading}>
        {detail.history.length === 0 ? (
          <p className={styles.note}>{C.history.none}</p>
        ) : (
          <ul className={styles.list} role="list">
            {detail.history.map((item) => (
              <li key={item.id} className={styles.figure}>
                <div className={styles.figureHead}>
                  <span className={styles.name}>{item.cycle.name}</span>
                  <GradeChip label={item.finalGrade.label} />
                </div>
                <span className={styles.muted}>{REVIEWS.period(formatDate(item.cycle.periodFrom, { dense: true, today }), formatDate(item.cycle.periodTo, { dense: true, today }))}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
