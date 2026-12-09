// Step two: the check. Every line of the file is read and judged before anything is sent; the lines that are ready can be
// added while the others wait for the file to be fixed.
import { Button, InlineMessage } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { Block } from '../components/frames.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import { CSV_MAX_LINES, type CsvPerson } from './csv.ts';
import { LinesTable } from './LinesTable.tsx';
import { problemText } from './results.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';

export interface CheckStepProps {
  lines: readonly CsvPerson[];
  truncated: boolean;
  onBack: () => void;
  onStart: () => void;
  focusTitle: boolean;
}

/** The findings of one line: "Ready", or each problem, in words with a shape. */
function Findings({ line }: { line: CsvPerson }): ReactNode {
  if (line.problems.length === 0) {
    return (
      <StateChip kind="bulkLine" state="ready">
        {PEOPLE.bulk.preview.ok}
      </StateChip>
    );
  }
  return line.problems.map((problem) => (
    <StateChip key={problem.kind} kind="bulkLine" state="problem">
      {problemText(problem)}
    </StateChip>
  ));
}

export function CheckStep({ lines, truncated, onBack, onStart, focusTitle }: CheckStepProps): ReactNode {
  const viewOnly = useViewOnly();
  const ready = lines.filter((line) => line.problems.length === 0).length;
  const bad = lines.length - ready;
  const summaryId = useId();
  return (
    <div className={styles.bulk}>
      <Block title={PEOPLE.bulk.preview.heading} level={3} focusTitle={focusTitle}>
        <Muted as="p" id={summaryId}>
          {lines.length === 0 ? PEOPLE.bulk.checkNeed : PEOPLE.bulk.preview.summary(ready, bad)}
        </Muted>
        {truncated ? <InlineMessage variant="warning">{PEOPLE.bulk.preview.truncated(CSV_MAX_LINES)}</InlineMessage> : null}
        {bad > 0 ? <InlineMessage variant="info">{PEOPLE.bulk.preview.fixHint}</InlineMessage> : null}
      </Block>
      <LinesTable
        lines={lines}
        resultHeader={PEOPLE.bulk.table.result}
        detail={(line) => PEOPLE.bulk.preview.detail(line.workEmail, line.departmentName, line.managerEmail)}
        result={(line) => (
          <span className={styles.result}>
            <Findings line={line} />
          </span>
        )}
      />
      <div className={styles.actions}>
        <Button onPress={onBack}>{PEOPLE.bulk.back}</Button>
        <Button variant="primary" {...(ready === 0 ? { disabledReasonId: summaryId } : viewOnlyProps(viewOnly))} onPress={onStart}>
          {PEOPLE.bulk.start(ready)}
        </Button>
      </div>
    </div>
  );
}
