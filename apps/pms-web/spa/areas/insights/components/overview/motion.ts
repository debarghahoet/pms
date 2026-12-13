/** A card or tile whose data has just arrived fades in (the kit's motion utility, --motion-fast); while loading it stands still. */
export const rise = (loaded: boolean): { className?: string } => (loaded ? { className: 'motion-arrive' } : {});
