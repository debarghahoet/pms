// The three steps of adding a file of people, in order: the file, the check, the run. What the person typed and the
// lines read from it live here; the run's own state is the run's (./useBulkRun.ts).
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { newIdempotencyKey } from '../../../apiClient.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { lookUpPeopleRequest } from '../mutations.ts';
import { CheckStep } from './CheckStep.tsx';
import { type CsvPerson, readPeople } from './csv.ts';
import { FileStep } from './FileStep.tsx';
import { type ManagerFinding, managerFindings, managersToLookUp } from './managers.ts';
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
  const { api } = useWorkspace();
  const [stage, setStage] = useState<Stage>('file');
  const [checking, setChecking] = useState(false);
  /** The lines whose manager is not in the file or the people list, by line number. */
  const [findings, setFindings] = useState<ReadonlyMap<number, ManagerFinding>>(new Map());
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
  const check = async (source: string): Promise<void> => {
    const read = readPeople(source, departments);
    // One request asks about every manager the file does not hold itself. If it cannot be made, the preview claims nothing
    // about the people list, and the run still says "Manager not found" for any line the server could not place.
    const wanted = managersToLookUp(read.people);
    let existing: ReadonlySet<string> | null = new Set();
    if (wanted.length > 0) {
      setChecking(true);
      try {
        existing = new Set((await lookUpPeopleRequest(api, wanted, newIdempotencyKey())).found);
      } catch {
        existing = null;
      }
      setChecking(false);
    }
    setLines(read.people);
    setTruncated(read.truncated);
    setFindings(managerFindings(read.people, existing));
    go('check');
  };
  const ready = lines.filter((line) => line.problems.length === 0);

  if (stage === 'file') return <FileStep text={text} onText={setText} onCheck={check} checking={checking} focusTitle={moved} />;
  if (stage === 'check') {
    return (
      <CheckStep
        lines={lines}
        truncated={truncated}
        findings={findings}
        onBack={() => go('file')}
        onStart={() => {
          go('run');
          void run.start(lines, new Set(findings.keys()));
        }}
        focusTitle={moved}
      />
    );
  }
  return <RunStep lines={lines} run={run} ready={ready.length} focusTitle={moved} />;
}
