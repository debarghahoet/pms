// Which tour to offer next: a rule of the host, kept apart from its state and its dialog so it reads and tests alone.
import { covers, type TourRecord } from './prefs.ts';
import type { TourDef, TourId } from './tours.ts';

export type Records = Readonly<Partial<Record<TourId, TourRecord>>>;

/** The first tour to offer: one with no record for its version, once every tour before it was finished. */
export function nextToOffer(tours: readonly TourDef[], records: Records): TourDef | null {
  for (const tour of tours) {
    const record = records[tour.id] ?? null;
    if (!covers(record, tour)) return tour;
    if (record.outcome !== 'finished') return null; // someone who dismissed a tour is not pressed with the rest
  }
  return null;
}
