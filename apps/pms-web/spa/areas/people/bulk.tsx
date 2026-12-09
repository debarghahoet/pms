// Add several people from a file: a drawer (`?add=many`) with three steps. Upload a CSV file or paste its text, which is
// read here in the browser; check every line before anything is sent; then add the people one request at a time with a
// progress bar and a result for each line. Managers named in the file may come in any order, so everyone is added first
// and the managers are set after, by work email. A line that already exists says so; a line that fails says why and the
// run goes on. A reach that fails (no answer, a pause) ends the run, and the lines not yet added say they were not.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, ProgressBar, StatusChip, type StatusTone, TextArea, toast } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { PEOPLE, refusalText } from './copy.ts';
import { CSV_MAX_CHARS, CSV_MAX_LINES, CSV_TEMPLATE, type CsvPerson, type CsvProblem, readPeople } from './csv.ts';
import { refusalOf } from './errors.ts';
import styles from './people.module.css';

type Step = 'file' | 'check' | 'run' | 'done';

/**
 * Every request of the run counts against the session's rate limit (120 a minute, shared with the rest of the page), and
 * a file of 500 people is up to 1,000 requests. So the run keeps to this many in any minute, which leaves the page its
 * own reads, and a request the limit still turns away (it never reached the handler, so it changed nothing) waits and
 * goes again, up to `BULK_RETRIES` times.
 */
export const BULK_REQUESTS_PER_MINUTE = 100;
export const BULK_RETRY_WAIT_MS = 10_000;
export const BULK_RETRIES = 6;
const MINUTE_MS = 60_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A request the rate limit turned away: its own JSON error, not the paused page a system failure is. */
const rateLimited = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && error.code === 'RATE_LIMITED';

type LineResult =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'working' }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'added'; readonly manager: 'none' | 'working' | 'set' | 'missing' | 'failed' }
  | { readonly kind: 'exists' }
  | { readonly kind: 'failed'; readonly reason: string };

const problemText = (problem: CsvProblem): string => {
  const words = PEOPLE.bulk.problems;
  return problem.kind === 'department' ? words.department(problem.name) : words[problem.kind];
};

/** Why a line was not added, in words: the people module's reason when it gave one. */
function failureOf(error: unknown): string {
  if (rateLimited(error)) return PEOPLE.bulk.result.limited;
  const reason = refusalOf(error);
  return (reason === null ? null : refusalText(reason)) ?? PEOPLE.actions.failed;
}

/** A failure of reaching the server at all (no answer, a pause, a read-only deploy): the run cannot go on. */
const unreachable = (error: unknown): boolean => error instanceof ApiError && error.kind !== 'rejected' && error.kind !== 'contract';

function downloadTemplate(): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = PEOPLE.bulk.templateName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface BulkDrawerProps {
  isOpen: boolean;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function BulkDrawer({ isOpen, departments, onClose }: BulkDrawerProps): ReactNode {
  const [running, setRunning] = useState(false);
  return (
    <Drawer
      title={PEOPLE.bulk.title}
      description={PEOPLE.bulk.help}
      size="lg"
      isOpen={isOpen}
      onOpenChange={(open) => !open && !running && onClose()}
      isDismissable={!running}
      isKeyboardDismissDisabled={running}
      closeLabel={PEOPLE.close}
    >
      {isOpen ? <BulkBody departments={departments} onRunning={setRunning} /> : null}
    </Drawer>
  );
}

function BulkBody({ departments, onRunning }: { departments: readonly WsPeopleDepartment[]; onRunning: (running: boolean) => void }): ReactNode {
  const { api } = useWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const [step, setStep] = useState<Step>('file');
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [lines, setLines] = useState<readonly CsvPerson[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [results, setResults] = useState<readonly LineResult[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [halted, setHalted] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const sentAt = useRef<number[]>([]); // when each request of the run went out, for the minute's count
  const [waiting, setWaiting] = useState(false);
  const startId = useId();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onRunning(false);
    };
  }, [onRunning]);

  const check = (source: string): void => {
    const read = readPeople(source, departments);
    setLines(read.people);
    setTruncated(read.truncated);
    setStep('check');
  };

  const onFile = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    setFileError(null);
    if (file.size > CSV_MAX_CHARS * 2) {
      setFileError(PEOPLE.bulk.fileTooBig);
      return;
    }
    try {
      const content = await file.text();
      setText(content);
      check(content);
    } catch {
      setFileError(PEOPLE.bulk.fileFailed);
    } finally {
      if (input.current !== null) input.current.value = ''; // the same file may be chosen again
    }
  };

  const ready = lines.filter((line) => line.problems.length === 0);
  const withManager = ready.filter((line) => line.managerEmail !== '');

  const setResult = (index: number, result: LineResult): void => {
    if (alive.current) setResults((current) => current.map((existing, at) => (at === index ? result : existing)));
  };
  const tick = (): void => {
    if (alive.current) setProgress((current) => ({ ...current, done: current.done + 1 }));
  };

  /** Sends one request, once the minute has room, and again after a wait if the limit still refuses it. */
  const paced = async <T,>(send: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt += 1) {
      for (;;) {
        const now = Date.now();
        sentAt.current = sentAt.current.filter((at) => now - at < MINUTE_MS);
        const oldest = sentAt.current[0];
        if (sentAt.current.length < BULK_REQUESTS_PER_MINUTE || oldest === undefined) break;
        if (alive.current) setWaiting(true);
        await sleep(oldest + MINUTE_MS - now + 50);
      }
      if (alive.current) setWaiting(false);
      sentAt.current.push(Date.now());
      try {
        return await send();
      } catch (error) {
        if (!rateLimited(error) || attempt >= BULK_RETRIES || !alive.current) throw error;
        setWaiting(true);
        await sleep(BULK_RETRY_WAIT_MS);
      }
    }
  };

  const run = async (): Promise<void> => {
    setStep('run');
    onRunning(true);
    setHalted(false);
    setResults(lines.map((line) => (line.problems.length === 0 ? { kind: 'waiting' } : { kind: 'skipped' })));
    setProgress({ done: 0, total: ready.length + withManager.length });
    const ids = new Map<number, string>();
    let stopped = false;

    // 1. Everyone, one request at a time, so that every manager exists before the second pass.
    for (const [index, line] of lines.entries()) {
      if (line.problems.length > 0 || !alive.current) continue;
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
        };
        const key = newIdempotencyKey();
        const made = (await paced(() => api.request(WS_PEOPLE_ENDPOINTS['API-305'], { body, idempotencyKey: key }))).data;
        ids.set(index, made.personId);
        setResult(index, { kind: 'added', manager: line.managerEmail === '' ? 'none' : 'working' });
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
      if (line.problems.length > 0 || line.managerEmail === '' || !alive.current) continue;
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
        await paced(() => api.request(WS_PEOPLE_ENDPOINTS['API-306'], { params: { id }, body: { managerEmail: line.managerEmail }, idempotencyKey: key }));
        setResult(index, { kind: 'added', manager: 'set' });
      } catch (error) {
        if (unreachable(error)) stopped = true;
        setResult(index, { kind: 'added', manager: refusalOf(error) === 'manager_not_found' ? 'missing' : 'failed' });
      }
      tick();
    }

    // One read of everything the run changed, not one per line.
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['people'] }), queryClient.invalidateQueries({ queryKey: ['org'] })]);
    await router.invalidate();
    onRunning(false);
    if (!alive.current) return;
    setWaiting(false);
    setHalted(stopped);
    setStep('done');
    if (ids.size > 0) toast.success(PEOPLE.bulk.finishedToast(ids.size));
  };

  if (step === 'file') {
    return (
      <div className={styles.bulk}>
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{PEOPLE.bulk.columnsHeading}</h3>
          <p className={styles.text}>{PEOPLE.bulk.columns.join(' · ')}</p>
        </div>
        <div className={styles.chips}>
          <Button onPress={downloadTemplate}>{PEOPLE.bulk.template}</Button>
          <Button onPress={() => input.current?.click()}>{PEOPLE.bulk.upload}</Button>
          <input ref={input} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(event) => void onFile(event.target.files?.[0])} />
        </div>
        {fileError === null ? null : (
          <InlineMessage variant="error" live>
            {fileError}
          </InlineMessage>
        )}
        <TextArea label={PEOPLE.bulk.pasteLabel} description={PEOPLE.bulk.pastePlaceholder} value={text} onChange={setText} />
        <div className={styles.chips}>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => (text.trim() === '' ? setFileError(PEOPLE.bulk.checkNeed) : check(text))}>
            {PEOPLE.bulk.check}
          </Button>
          <Button slot="close">{PEOPLE.cancel}</Button>
        </div>
      </div>
    );
  }

  const bad = lines.length - ready.length;
  if (step === 'check') {
    return (
      <div className={styles.bulk}>
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{PEOPLE.bulk.preview.heading}</h3>
          <p className={styles.muted} id={startId}>
            {lines.length === 0 ? PEOPLE.bulk.checkNeed : PEOPLE.bulk.preview.summary(ready.length, bad)}
          </p>
          {truncated ? <InlineMessage variant="warning">{PEOPLE.bulk.preview.truncated(CSV_MAX_LINES)}</InlineMessage> : null}
          {bad > 0 ? <InlineMessage variant="info">{PEOPLE.bulk.preview.fixHint}</InlineMessage> : null}
        </div>
        <div className={styles.scroll}>
          <ul className={styles.lines} aria-label={PEOPLE.bulk.preview.caption}>
            {lines.map((line) => (
              <li key={line.line} className={styles.line}>
                <span className={styles.lineNumber}>{PEOPLE.bulk.preview.line(line.line)}</span>
                <span className={styles.words}>
                  <span className={styles.name}>{line.displayName === '' ? line.workEmail : line.displayName}</span>
                  <span className={styles.muted}>{[line.workEmail, line.departmentName, line.managerEmail === '' ? '' : PEOPLE.bulk.preview.reportsTo(line.managerEmail)].filter((part) => part !== '').join(' · ')}</span>
                </span>
                <span className={styles.lineResult}>
                  {line.problems.length === 0 ? (
                    <StatusChip tone="positive" icon="check-circle">
                      {PEOPLE.bulk.preview.ok}
                    </StatusChip>
                  ) : (
                    line.problems.map((problem) => (
                      <StatusChip key={problem.kind} tone="danger" icon="error">
                        {problemText(problem)}
                      </StatusChip>
                    ))
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.chips}>
          <Button onPress={() => setStep('file')}>{PEOPLE.bulk.back}</Button>
          <Button variant="primary" {...(ready.length === 0 ? { disabledReasonId: startId } : viewOnlyProps(viewOnly))} onPress={() => void run()}>
            {PEOPLE.bulk.start(ready.length)}
          </Button>
        </div>
      </div>
    );
  }

  const count = (kind: LineResult['kind']): number => results.filter((result) => result.kind === kind).length;
  const failed = count('failed');
  return (
    <div className={styles.bulk}>
      <div className={styles.block}>
        <h3 className={styles.blockTitle}>{step === 'done' ? PEOPLE.bulk.running.doneHeading : PEOPLE.bulk.running.heading}</h3>
        <ProgressBar
          label={PEOPLE.bulk.running.progressLabel}
          value={progress.total === 0 ? 0 : (progress.done / progress.total) * 100}
          valueText={PEOPLE.bulk.running.progress(progress.done, progress.total)}
        />
        {step === 'done' ? <p className={styles.muted}>{PEOPLE.bulk.result.summary(count('added'), count('exists'), failed)}</p> : null}
        {halted ? <InlineMessage variant="warning">{PEOPLE.bulk.result.stoppedNote}</InlineMessage> : null}
        {/* the line is always there, so a pause for the request limit moves nothing */}
        <p className={styles.muted} role="status">
          {waiting && step === 'run' ? PEOPLE.bulk.running.waiting : ''}
        </p>
      </div>
      <div className={styles.scroll}>
        <ul className={styles.lines} aria-label={PEOPLE.bulk.preview.caption}>
          {lines.map((line, index) => (
            <li key={line.line} className={styles.line}>
              <span className={styles.lineNumber}>{PEOPLE.bulk.preview.line(line.line)}</span>
              <span className={styles.words}>
                <span className={styles.name}>{line.displayName === '' ? line.workEmail : line.displayName}</span>
                <span className={styles.muted}>{line.workEmail}</span>
              </span>
              <ResultChips result={results[index] ?? { kind: 'waiting' }} />
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.chips}>
        {step === 'done' ? (
          <Button variant="primary" slot="close">
            {PEOPLE.bulk.done}
          </Button>
        ) : (
          <Button variant="primary" isPending pendingLabel={PEOPLE.bulk.starting} onPress={() => undefined}>
            {PEOPLE.bulk.start(ready.length)}
          </Button>
        )}
      </div>
    </div>
  );
}

const RESULT_TONE: Readonly<Record<LineResult['kind'], StatusTone>> = {
  waiting: 'neutral',
  working: 'info',
  skipped: 'warning',
  added: 'positive',
  exists: 'info',
  failed: 'danger',
};

/** A line's result as chips: always words, with the tone and shape supporting them. */
function ResultChips({ result }: { result: LineResult }): ReactNode {
  const words = PEOPLE.bulk.result;
  const label =
    result.kind === 'added'
      ? words.added
      : result.kind === 'failed'
        ? words.failed
        : words[result.kind];
  const icon = result.kind === 'added' ? 'check-circle' : result.kind === 'failed' ? 'error' : result.kind === 'skipped' ? 'triangle' : undefined;
  return (
    <span className={styles.lineResult}>
      <StatusChip tone={RESULT_TONE[result.kind]} {...(icon === undefined ? {} : { icon })}>
        {label}
      </StatusChip>
      {result.kind === 'failed' ? <span className={styles.muted}>{result.reason}</span> : null}
      {result.kind === 'added' && result.manager !== 'none' ? (
        <span className={styles.muted}>{result.manager === 'working' ? words.managerWorking : result.manager === 'set' ? words.managerSet : result.manager === 'missing' ? words.managerMissing : words.managerFailed}</span>
      ) : null}
    </span>
  );
}
