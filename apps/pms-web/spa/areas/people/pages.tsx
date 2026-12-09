// The people area's chunk entry: its two pages, each composed from the part of the area that serves it. The directory and
// its views are in ./list, a person's details in ./person, and what only an admin uses is split off again behind
// ./lazy.ts, so this chunk carries the first screen alone.
export { PeoplePage } from './list/PeoplePage.tsx';
export { PersonPage } from './person/PersonPage.tsx';
