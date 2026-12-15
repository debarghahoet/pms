// The props of a Home card with nothing in it: the kit's EmptyCard props (its placeholder kind is required), with the button given as a place to go.
import type { EmptyCardProps } from '@pms/ui';

/** Each member of the union without `action`: `Omit` alone would flatten the union and lose which kinds need `columns`. */
export type WithoutAction<T> = T extends unknown ? Omit<T, 'action'> : never;

export type HomeEmptyCardProps = WithoutAction<EmptyCardProps> & {
  /** The one way to fill it: where it goes, and what the button says. Left out, no button. */
  action?: { href: string; label: string };
};
