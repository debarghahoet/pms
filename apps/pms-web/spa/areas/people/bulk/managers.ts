// The check on the managers a file names, before anything is added. A line's manager must be someone who can be one when
// the line is added: a person who is already in the workspace, or a line of the same file that will be added first. A
// manager who is neither is not a mistake the file can be blamed for in every case (the address may be a typing slip, or
// a person who has not been added yet), so it is a finding, not a problem: the line stays ready and the admin chooses to
// fix the file or add the line without a manager. The server checks again and has the last word.
import type { CsvPerson } from './csv.ts';

export type ManagerFinding =
  /** The manager is not in the people list and not in the file. */
  | { readonly kind: 'unknown' }
  /** The manager has a line in the file, but that line has a problem, so they will not be added. */
  | { readonly kind: 'fileLine'; readonly line: number };

const ready = (line: CsvPerson): boolean => line.problems.length === 0;

/** The addresses to ask the server about: managers of ready lines who are not a ready line of the file, each once. */
export function managersToLookUp(lines: readonly CsvPerson[]): string[] {
  const inFile = new Set(lines.filter(ready).map((line) => line.workEmail));
  return [...new Set(lines.filter((line) => ready(line) && line.managerEmail !== '' && !inFile.has(line.managerEmail)).map((line) => line.managerEmail))];
}

/**
 * The findings by line number. `existing` is what the server said exists (lower case), or null when it could not be
 * asked: then nothing is claimed about the people list, and the run's own checks catch what is wrong.
 */
export function managerFindings(lines: readonly CsvPerson[], existing: ReadonlySet<string> | null): ReadonlyMap<number, ManagerFinding> {
  const findings = new Map<number, ManagerFinding>();
  if (existing === null) return findings;
  const inFile = new Set(lines.filter(ready).map((line) => line.workEmail));
  const elsewhere = new Map(lines.filter((line) => !ready(line)).map((line) => [line.workEmail, line.line] as const));
  for (const line of lines) {
    if (!ready(line) || line.managerEmail === '' || inFile.has(line.managerEmail) || existing.has(line.managerEmail)) continue;
    const there = elsewhere.get(line.managerEmail);
    findings.set(line.line, there === undefined ? { kind: 'unknown' } : { kind: 'fileLine', line: there });
  }
  return findings;
}
