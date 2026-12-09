// React Aria positions a popover or tooltip with an inline z-index of 100000; the stacking token wins here.
// It is the one inline style the kit keeps for stacking, since a rule in a CSS module cannot beat an inline value.
export const STACKING = { zIndex: 'var(--z-popover)' } as const;
