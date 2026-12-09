// Step three: the run, and when it ends, the summary. A progress bar with its figures in words, a result for each line,
// and one status line that says when the run pauses for the request limit and, at the end, what was added.
import { Button, InlineMessage, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Block } from '../components/frames.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import type { CsvPerson } from './csv.ts';
import { LinesTable } from './LinesTable.tsx';
import { ResultChips } from './ResultChips.tsx';
import type { BulkRun } from './useBulkRun.ts';

export interface RunStepProps {
  lines: readonly CsvPerson[];
  run: BulkRun;
  /** How many lines were ready, which the pending button's words repeat. */
  ready: number;
  focusTitle: boolean;
}

export function RunStep({ lines, run, ready, focusTitle }: RunStepProps): ReactNode {
  const done = run.status === 'done';
  const words = PEOPLE.bulk;
  const count = (kind: string): number => run.results.filter((result) => result.kind === kind).length;
  // one line that is always there, so a pause for the request limit, or the summary at the end, is read out and moves nothing
  const status = done ? words.result.summary(count('added'), count('exists'), count('failed')) : run.waiting ? words.running.waiting : '';
  return (
    <div className={styles.bulk}>
      <Block title={done ? words.running.doneHeading : words.running.heading} level={3} focusTitle={focusTitle}>
        <ProgressBar
          label={words.running.progressLabel}
          value={run.progress.total === 0 ? 0 : (run.progress.done / run.progress.total) * 100}
          valueText={words.running.progress(run.progress.done, run.progress.total)}
        />
        {run.halted ? <InlineMessage variant="warning">{words.result.stoppedNote}</InlineMessage> : null}
        <Muted as="p" role="status">
          {status}
        </Muted>
      </Block>
      <LinesTable
        lines={lines}
        resultHeader={words.table.result}
        detail={(line) => line.workEmail}
        result={(_line, index) => <ResultChips result={run.results[index] ?? { kind: 'waiting' }} />}
      />
      <div className={styles.actions}>
        {done ? (
          <Button variant="primary" slot="close">
            {words.done}
          </Button>
        ) : (
          <Button variant="primary" isPending pendingLabel={words.starting} onPress={() => undefined}>
            {words.start(ready)}
          </Button>
        )}
      </div>
    </div>
  );
}
