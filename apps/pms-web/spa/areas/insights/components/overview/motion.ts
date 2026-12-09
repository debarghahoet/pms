/** A card or tile that has just loaded rises in (the kit's motion utility); while loading it stands still. */
export const rise = (loaded: boolean): { className?: string } => (loaded ? { className: 'motion-rise' } : {});
