// The guided tours (docs/dev/workspace-ui.md, "Tours"): the host the shell mounts, `startTour` and `useTour` for the
// person menu, and the definitions.
export { isViewingAs } from '../viewAs/session.ts';
export { nextToOffer } from './offer.ts';
export { TourHost, type TourHostProps } from './TourHost.tsx';
export { startTour, type TourChoice, useTour } from './store.ts';
export { offeredFor, TOUR_IDS, TOURS, type TourDef, type TourId, toursFor } from './tours.ts';
