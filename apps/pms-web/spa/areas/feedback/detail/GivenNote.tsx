// Given feedback's text: the subject and the manager chain read it from the results, its author from their own answer.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { InlineMessage, PlainText, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Block } from '../common/Block.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { useRequestResults } from '../queries.ts';
import styles from './detail.module.css';

/** What the note's block shows, separate from where it comes from. */
export interface GivenNoteViewProps {
  title: string;
  /** The words, or null when there are none to show. */
  text: string | null;
  loading: boolean;
  failed: boolean;
  withheld: boolean;
  shared: boolean;
}

export function GivenNoteView({ title, text: words, loading, failed, withheld, shared }: GivenNoteViewProps): ReactNode {
  return (
    <Block title={title}>
      {loading ? (
        <div className={styles.noteBox} aria-busy="true">
          <SkeletonBar width="90%" />
        </div>
      ) : failed ? (
        <InlineMessage variant="error">{FEEDBACK.drawer.failed}</InlineMessage>
      ) : withheld ? (
        <InlineMessage variant="info">{FEEDBACK.drawer.withheld}</InlineMessage>
      ) : words === null ? null : (
        <div className={styles.noteBox}>
          <PlainText text={words} />
        </div>
      )}
      <p className={text.muted}>{shared ? FEEDBACK.drawer.givenShared : FEEDBACK.drawer.givenPrivate}</p>
    </Block>
  );
}

/** Reads the results for those who may (the subject and the manager chain); the author has their own answer already. */
export function GivenNote({ detail }: { detail: WsFeedbackDetail }): ReactNode {
  const results = useRequestResults(detail.id, detail.view !== 'none');
  const own = detail.mine?.answers[0]?.text ?? null;
  const fromResults = results.data?.view === 'full' ? (results.data.responses[0]?.answers[0]?.text ?? null) : (results.data?.comments[0]?.text ?? null);
  return (
    <GivenNoteView
      title={detail.mine === null ? FEEDBACK.drawer.givenNote : FEEDBACK.drawer.youWrote}
      text={detail.view === 'none' ? own : fromResults}
      loading={detail.view !== 'none' && results.isPending}
      failed={results.isError}
      withheld={detail.mine?.withheld === true}
      shared={detail.sharedWithManager}
    />
  );
}
