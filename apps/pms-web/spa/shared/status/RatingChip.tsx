// The pilot's KPI rating as a chip: its word, with its family's colour and shape from the one `stateTone` map (the strong green and a
// star for Beyond expectations). Read-only here; the manager's picker is `ratingOptions`, in the same look.
import { PILOT_LEVELS, type PilotLevel, pilotLevelLabel } from '@pms/contracts/api';
import { type IconName, StatusChip, type StatusChoiceOption } from '@pms/ui';
import type { ReactNode } from 'react';
import { type StateOf, stateTone } from './stateTone.ts';

type RatingState = StateOf<'pilotRating'>;

interface Look {
  state: RatingState;
  strong?: boolean;
  glyph?: IconName;
}

/** The level's state in the map, and the look only the top rating has. */
const RATING_LOOK: Readonly<Record<PilotLevel, Look>> = {
  1: { state: 'not_started' },
  2: { state: 'off_track' },
  3: { state: 'on_track' },
  4: { state: 'beyond', strong: true, glyph: 'star' },
};

export function RatingChip({ level }: { level: number }): ReactNode {
  const look = RATING_LOOK[level as PilotLevel];
  if (look === undefined) return null;
  return (
    <StatusChip family={stateTone('pilotRating', look.state)} {...(look.strong ? { strong: true } : {})} {...(look.glyph ? { glyph: look.glyph } : {})}>
      {pilotLevelLabel(level)}
    </StatusChip>
  );
}

/** The four ratings as the picker's options, by `value` = the level. */
export const ratingOptions: readonly StatusChoiceOption[] = PILOT_LEVELS.map(({ level, label }): StatusChoiceOption => {
  const look: Look = RATING_LOOK[level] ?? ({ state: 'not_started' } satisfies Look);
  return { value: String(level), label, family: stateTone('pilotRating', look.state), ...(look.strong ? { strong: true } : {}), ...(look.glyph ? { glyph: look.glyph } : {}) };
});
