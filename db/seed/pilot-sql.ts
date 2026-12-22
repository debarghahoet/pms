// The pilot layer as one SQL file (pilot branch only), sealed with the current KEK as the content tier is: the synthetic-only guard, the
// data keys its sealed cells need, then its rows. It goes after seed-plain.sql and seed-content.sql, which hold the people it is about.
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import type { Seed } from './build.ts';
import { writePilot } from './pilot.ts';
import { writePilotBulk } from './pilot-bulk.ts';
import { seedSealer } from './seal.ts';
import { SYNTHETIC_ONLY_GUARD, tierStatements } from './sql.ts';

export async function pilotStatements(seed: Pick<Seed, 'asOf' | 'org'>, kek: Parameters<typeof seedSealer>[0]): Promise<string[]> {
  const { ops } = writePilot(seed.org);
  const sealer = await seedSealer(kek, ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${seed.asOf}T03:30:00.000Z`);
  // Reseeding clears the inbox: its items follow from the data, and the reminders' run makes the real ones again (the demo's own are written below).
  return [SYNTHETIC_ONLY_GUARD, ...sealer.header, 'DELETE FROM pilot_notification;', ...(await tierStatements(ops, 'content', sealer.seal))];
}

/** The fuller demo (pilot-bulk.ts) as one SQL file, applied after seed-pilot.sql: the same guard and data keys, insert-only, and the inbox left as it is. */
export async function pilotBulkStatements(seed: Pick<Seed, 'asOf' | 'org'>, kek: Parameters<typeof seedSealer>[0]): Promise<string[]> {
  const { ops } = writePilotBulk(seed.org);
  const sealer = await seedSealer(kek, ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${seed.asOf}T03:30:00.000Z`);
  return [SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(ops, 'content', sealer.seal))];
}
