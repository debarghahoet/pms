// The pilot layer as one SQL file (pilot branch only), sealed with the current KEK as the content tier is: the synthetic-only guard, the
// data keys its sealed cells need, then its rows. It goes after seed-plain.sql and seed-content.sql, which hold the people it is about.
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import type { Seed } from './build.ts';
import { writePilot } from './pilot.ts';
import { seedSealer } from './seal.ts';
import { SYNTHETIC_ONLY_GUARD, tierStatements } from './sql.ts';

export async function pilotStatements(seed: Pick<Seed, 'asOf' | 'org'>, kek: Parameters<typeof seedSealer>[0]): Promise<string[]> {
  const { ops } = writePilot(seed.org);
  const sealer = await seedSealer(kek, ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${seed.asOf}T03:30:00.000Z`);
  return [SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(ops, 'content', sealer.seal))];
}
