// The run that adds a file's people: everyone first, one request at a time, then their managers by work email, so that
// managers named in the file may come in any order. A line that already exists says so; a line that fails says why and
// the run goes on. A reach that fails (no answer, a pause) ends the run, and the lines not yet added say they were not.
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../apiClient.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { refusalOf } from '../errors.ts';
import { addPersonRequest, updatePersonRequest } from '../mutations.ts';
import { PEOPLE_READS } from '../queries.ts';
import type { CsvPerson } from './csv.ts';
import { createPacer, unreachable } from './pacing.ts';
import { failureOf, type LineResult } from './results.ts';

export type RunStatus = 'idle' | 'running' | 'done';

export interface BulkRun {
  status: RunStatus;
  /** One result per line of the file, in the file's order. */
  results: readonly LineResult[];
  progress: { done: number; total: number };
  /** The run is pausing for the request limit. */
  waiting: boolean;
  /** The service could not be reached, so the run stopped before the end. */
  halted: boolean;
  /** How many people the run added. */
  added: number;
  /** `withoutManager` holds the numbers of the lines to add with no manager: their manager is not in the file or the people list. */
  start: (lines: readonly CsvPerson[], withoutManager?: ReadonlySet<number>) => Promise<void>;
}

const isReady = (line: CsvPerson): boolean => line.problems.length === 0;

/** `onRunning` says whether a run is on, so the drawer can refuse to be dismissed under it. */
export function useBulkRun(onRunning: (running: boolean) => void, onFinished: (added: number) => void): BulkRun {
  const { api } = useWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();
  const alive = useRef(true);
  const [status, setStatus] = useState<RunStatus>('idle');
  const [results, setResults] = useState<readonly LineResult[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [waiting, setWaiting] = useState(false);
  const [halted, setHalted] = useState(false);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onRunning(false);
    };
  }, [onRunning]);

  const start = useCallback(
    async (lines: readonly CsvPerson[], withoutManager: ReadonlySet<number> = new Set()): Promise<void> => {
      const setResult = (index: number, result: LineResult): void => {
        if (alive.current) setResults((current) => current.map((existing, at) => (at === index ? result : existing)));
      };
      const tick = (): void => {
        if (alive.current) setProgress((current) => ({ ...current, done: current.done + 1 }));
      };
      const paced = createPacer({ alive: () => alive.current, onWaiting: setWaiting });
      const ready = lines.filter(isReady);
      setStatus('running');
      onRunning(true);
      setHalted(false);
      setResults(lines.map((line) => (isReady(line) ? { kind: 'waiting' } : { kind: 'skipped' })));
      const managed = (line: CsvPerson): boolean => line.managerEmail !== '' && !withoutManager.has(line.line);
      setProgress({ done: 0, total: ready.length + ready.filter(managed).length });
      const ids = new Map<number, string>();
      let stopped = false;

      // 1. Everyone, one request at a time, so that every manager exists before the second pass.
      for (const [index, line] of lines.entries()) {
        if (!isReady(line) || !alive.current) continue;
        if (stopped) {
          setResult(index, { kind: 'failed', reason: PEOPLE.bulk.result.stopped });
          tick();
          continue;
        }
        setResult(index, { kind: 'working' });
        try {
          const body = {
            workEmail: line.workEmail,
            displayName: line.displayName,
            ...(line.designation === '' ? {} : { designation: line.designation }),
            ...(line.departmentId === null ? {} : { departmentId: line.departmentId }),
            ...(line.companyCode === '' ? {} : { companyCode: line.companyCode }),
          };
          const key = newIdempotencyKey();
          const made = await paced(() => addPersonRequest(api, body, key));
          ids.set(index, made.personId);
          setResult(index, { kind: 'added', manager: line.managerEmail === '' ? 'none' : managed(line) ? 'working' : 'left' });
        } catch (error) {
          if (unreachable(error)) {
            stopped = true;
            setResult(index, { kind: 'failed', reason: PEOPLE.bulk.result.stopped });
          } else if (refusalOf(error) === 'email_in_use') setResult(index, { kind: 'exists' });
          else setResult(index, { kind: 'failed', reason: failureOf(error) });
        }
        tick();
      }

      // 2. The managers, by work email: each is somewhere in the database by now, whatever order the file named them in.
      for (const [index, line] of lines.entries()) {
        if (!isReady(line) || !managed(line) || !alive.current) continue;
        const id = ids.get(index);
        if (id === undefined) {
          tick(); // not added, so no manager to set
          continue;
        }
        if (stopped) {
          setResult(index, { kind: 'added', manager: 'failed' });
          tick();
          continue;
        }
        try {
          const key = newIdempotencyKey();
          await paced(() => updatePersonRequest(api, id, { managerEmail: line.managerEmail }, key));
          setResult(index, { kind: 'added', manager: 'set' });
        } catch (error) {
          if (unreachable(error)) stopped = true;
          setResult(index, { kind: 'added', manager: refusalOf(error) === 'manager_not_found' ? 'missing' : 'failed' });
        }
        tick();
      }

      // One read of everything the run changed, not one per line.
      await Promise.all(PEOPLE_READS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      await router.invalidate();
      onRunning(false);
      if (!alive.current) return;
      setWaiting(false);
      setHalted(stopped);
      setAdded(ids.size);
      setStatus('done');
      onFinished(ids.size);
    },
    [api, queryClient, router, onRunning, onFinished],
  );

  return { status, results, progress, waiting, halted, added, start };
}
