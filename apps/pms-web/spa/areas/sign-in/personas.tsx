// The way into staging's persona sign-in (08 §A4.1a, WI-LL-55): the one chunk's entry. ./staging.ts and ./area.ts import
// this file only inside `import.meta.env.MODE === 'staging'`, so production's build has no chunk, no picker and no
// step-up form (test 4c, `npm run check:spa`); each root element carries the staging marker that build must not
// contain. The parts are in ./staging/.
export { PERSONA_COPY, PERSONA_MESSAGES, TEAM_LABELS } from './staging/copy.ts';
export { preparePersonas } from './staging/queries.ts';
export { StagingSignIn } from './staging/StagingSignIn.tsx';
export { PersonaStepUpPage } from './staging/StepUpPage.tsx';
