import { RECORD } from '../copy.ts';
import { nameFor } from '../model.ts';

type Person = { id: string; displayName: string };

/** "by [delegate] on behalf of [manager]" (09 SCR-05), with "you" for the viewer. */
export function byLine(author: Person, onBehalfOf: Person | null, me: string): string {
  return onBehalfOf ? RECORD.byOnBehalf(nameFor(author, me), nameFor(onBehalfOf, me)) : RECORD.by(nameFor(author, me));
}
