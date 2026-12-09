import type { WsTargetUnit } from '@pms/contracts/api';
import { TARGETS } from '../copy.ts';

/** What follows a number of this unit inside its field ("INR", "%"), as the kit's NumberField takes it: nothing for a plain number. */
export const unitSuffix = (unit: WsTargetUnit): { unit?: string } => {
  const suffix = TARGETS.entry.valueUnit[unit];
  return suffix === '' ? {} : { unit: suffix };
};
