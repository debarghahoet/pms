// Which product this build is (pilot branch): the full product, or the KPI-and-feedback pilot. The build variable
// `VITE_PRODUCT=pilot` selects the pilot; anything else, or none, is the full product, so the existing tests and the
// production build are unchanged. The Worker's own flag is `PRODUCT` (apps/pms-web/src/routes.ts); this is its
// browser twin and decides three things: the router's screens, the navigation and the shell's extras (tours).
export type Product = 'full' | 'pilot';

/** The build's product, folded at build time. */
export const PRODUCT: Product = import.meta.env.VITE_PRODUCT === 'pilot' ? 'pilot' : 'full';
