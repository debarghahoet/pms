// The seed (08 §13.3, §A2; WI-LL-07): one synthetic company with all three teams and their loops, deterministic for
// a given as-of date. Pure: no I/O, no clock. db/tools/seed.mjs writes it as SQL and files; the Worker tests apply
// the same statements to a local D1.
import { type Org, writeOrg } from './org.ts';
import { goLiveFile, type PeopleFile, peopleFiles, sha256Hex } from './people-files.ts';
import { parseIsoDate } from './time.ts';
import { type Op, SeedWriter } from './writer.ts';

/** The default "today" of the seed *(proposal)*: a Tuesday, when November's check-ins are in grace and the pods'
 * entry window for week 48 is open. Crons on staging move the data on from there. */
export const DEFAULT_AS_OF = '2026-12-01';

export interface SeedOptions {
  readonly asOf?: string;
}

export interface Seed {
  readonly asOf: string;
  readonly ops: readonly Op[];
  readonly org: Org;
  readonly files: readonly PeopleFile[];
}

export async function buildSeed(options: SeedOptions = {}): Promise<Seed> {
  const asOf = options.asOf ?? DEFAULT_AS_OF;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`seed: as-of is not a date: ${asOf}`);
  const w = new SeedWriter();
  const goLive = goLiveFile();
  const org = writeOrg(w, {
    asOf: parseIsoDate(asOf),
    goLiveFileSha256: await sha256Hex(goLive.text),
    goLiveFileNameSha256: await sha256Hex(goLive.name),
  });
  return { asOf, ops: w.ops, org, files: peopleFiles(org) };
}
