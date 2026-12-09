// The three steps of adding a file of people, in order: the file, the check, the run. What the person typed and the
// lines read from it live here; the run's own state is the run's (./useBulkRun.ts).
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { PEOPLE } from '../copy.ts';
import { CheckStep } from './CheckStep.tsx';
import { type CsvPerson, readPeople } from './csv.ts';
import { FileStep } from './FileStep.tsx';
import { RunStep } from './RunStep.tsx';
import { useBulkRun } from './useBulkRun.ts';

type Stage = 'file' | 'check' | 'run';

/** One toast for the whole run, not one per line. */
const announceFinished = (added: number): void => {
  if (added > 0) toast.success(PEOPLE.bulk.finishedToast(added));
};

export interface BulkBodyProps {
  departments: readonly WsPeopleDepartment[];
  /** Says whether a run is on, so the drawer cannot be dismissed under it. */
  onRunning: (running: boolean) => void;
}

export function BulkBody({ departments, onRunning }: BulkBodyProps): ReactNode {
  const [stage, setStage] = useState<Stage>('file');
  // after the first step, a step replaces the button that was pressed, so focus goes to the step's heading
  const [moved, setMoved] = useState(false);
  const [text, setText] = useState('');
  const [lines, setLines] = useState<readonly CsvPerson[]>([]);
  const [truncated, setTruncated] = useState(false);
  const run = useBulkRun(onRunning, announceFinished);

  const go = (next: Stage): void => {
    setMoved(true);
    setStage(next);
  };
  const check = (source: string): void => {
    const read = readPeople(source, departments);
    setLines(read.people);
    setTruncated(read.truncated);
    go('check');
  };
  const ready = lines.filter((line) => line.problems.length === 0);

  if (stage === 'file') return <FileStep text={text} onText={setText} onCheck={check} focusTitle={moved} />;
  if (stage === 'check') {
    return (
      <CheckStep
        lines={lines}
        truncated={truncated}
        onBack={() => go('file')}
        onStart={() => {
          go('run');
          void run.start(lines);
        }}
        focusTitle={moved}
      />
    );
  }
  return <RunStep lines={lines} run={run} ready={ready.length} focusTitle={moved} />;
}
