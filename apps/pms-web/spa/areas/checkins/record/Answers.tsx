// The record's answers as text nodes only (CMP-52), line breaks kept: each question as a section under its own h2, then
// the action items and the concern.
import type { RecordFull, RecordVersion } from '@pms/contracts/api';
import { PlainText } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { ItemList } from '../components/ItemList.tsx';
import { RECORD } from '../copy.ts';
import { type EditorModel, ownerName } from '../model.ts';
import styles from './record.module.css';

export interface AnswersProps {
  model: EditorModel;
  record: RecordFull;
  /** The version being read: its answers and its action items. */
  shown: Pick<RecordVersion, 'answers' | 'actionItems'>;
  me: string;
}

export function Answers({ model, record, shown, me }: AnswersProps): ReactNode {
  const answer = (questionId: string) => shown.answers.find((a) => a.questionId === questionId);
  const concern = model.concern ? answer(model.concern.id) : undefined;
  return (
    <div className={styles.content}>
      {model.content.map((question) => {
        const given = answer(question.id);
        const pointers = given?.type === 'pointers' ? given.value : [];
        const text = given?.type === 'text' ? given.value : '';
        return (
          <section key={question.id} className={styles.answer}>
            <h2 className={checkins.sectionTitle}>{question.label}</h2>
            {question.type === 'pointers' && pointers.length > 0 ? (
              <ul>
                {pointers.map((pointer, index) => (
                  // a version's pointers never change
                  <li key={index} className={checkins.plain}>
                    {pointer}
                  </li>
                ))}
              </ul>
            ) : question.type === 'text' ? (
              <PlainText text={text} empty={RECORD.notAnswered} />
            ) : (
              <p className={checkins.muted}>{RECORD.notAnswered}</p>
            )}
          </section>
        );
      })}
      {model.actionItems ? (
        <section className={styles.answer}>
          <h2 className={checkins.sectionTitle}>{RECORD.actions}</h2>
          <ItemList items={shown.actionItems} owner={(item) => ownerName(item.owner, record, me)} />
        </section>
      ) : null}
      {concern?.type === 'concern_flag' ? (
        <div className={styles.answer}>
          <p>{RECORD.concern(concern.value)}</p>
          {concern.value && concern.note ? <PlainText text={concern.note} /> : null}
        </div>
      ) : null}
    </div>
  );
}
