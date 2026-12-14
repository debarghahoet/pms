// The seed (08 §13.3, §A2; WI-LL-07): one synthetic company with all three teams and their loops, deterministic for
// a given as-of date. Pure: no I/O, no clock. db/tools/seed.mjs writes it as SQL and files; the Worker tests apply
// the same statements to a local D1.
import { writeReviewAssignments } from './assignments.ts';
import { writeCheckins } from './checkins.ts';
import { writeCycles, type SeedCycle } from './cycles.ts';
import { writeGoals, writeObjectives } from './goals.ts';
import { type Org, writeOrg } from './org.ts';
import { goLiveFile, type PeopleFile, peopleFiles, sha256Hex } from './people-files.ts';
import { type ConfigSource, readDefinitions, writeProgrammes } from './programmes.ts';
import { writeScorecards } from './scorecards.ts';
import { writeWorkspace } from './workspace.ts';
import { parseIsoDate } from './time.ts';
import { type Op, SeedWriter } from './writer.ts';

/** The default "today" of the seed *(proposal)*: a Tuesday, when November's check-ins are in grace and the pods'
 * entry window for week 48 is open. Crons on staging move the data on from there. */
export const DEFAULT_AS_OF = '2026-12-01';

export interface SeedOptions {
  /** The definition files under config/ (programmes and the company rating), as text. */
  readonly sources: readonly ConfigSource[];
  readonly asOf?: string;
  /**
   * A brand-new workspace: the departments, the people and who reports to whom, and nothing they would have done since (no goals, targets,
   * 1:1s, feedback, reviews, check-ins or cycles). It is how a new client's first day looks, for checking the screens that have nothing in them.
   * Synthetic only, and built into a database of its own (db/tools/seed.mjs `--people-only`).
   */
  readonly peopleOnly?: boolean;
}

export interface Seed {
  readonly asOf: string;
  readonly ops: readonly Op[];
  readonly org: Org;
  readonly cycles: readonly SeedCycle[];
  readonly files: readonly PeopleFile[];
}

export async function buildSeed(options: SeedOptions): Promise<Seed> {
  const asOf = options.asOf ?? DEFAULT_AS_OF;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`seed: as-of is not a date: ${asOf}`);
  const defs = readDefinitions(options.sources);
  const w = new SeedWriter();
  const goLive = goLiveFile();
  const org = writeOrg(w, {
    asOf: parseIsoDate(asOf),
    goLiveFileSha256: await sha256Hex(goLive.text),
    goLiveFileNameSha256: await sha256Hex(goLive.name),
  });
  if (options.peopleOnly === true) return { asOf, ops: w.ops, org, cycles: [], files: peopleFiles(org) };
  await writeProgrammes(w, org, defs);
  const cycles = writeCycles(w, org, defs);
  writeObjectives(w, org, cycles);
  writeCheckins(w, org, cycles);
  writeReviewAssignments(w, org, cycles);
  const pods = defs.programmes.get('perf-marketing-weekly');
  if (pods) await writeScorecards(w, org, cycles, pods);
  writeGoals(w, org, cycles);
  writeWorkspace(w, org);
  return { asOf, ops: w.ops, org, cycles, files: peopleFiles(org) };
}
