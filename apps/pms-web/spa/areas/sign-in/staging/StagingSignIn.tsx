// Staging's SCR-01 actions (08 §A4.1a): the provider's button, held with its reason until API-163 reports staging's
// OAuth client, then the persona picker. The route's loader has fetched the list, so this paints once. A list that
// didn't load holds the button too: without the provider, /auth/login answers an error page, not a sign-in.
import { useQuery } from '@tanstack/react-query';
import { rootRouteId, useRouteContext, useSearch } from '@tanstack/react-router';
import { type ReactNode, useId } from 'react';
import { ProviderButton } from '../signIn.tsx';
import { PERSONA_COPY } from './copy.ts';
import { PersonaForm } from './PersonaForm.tsx';
import { personaListQuery } from './queries.ts';
import styles from './staging.module.css';

export function StagingSignIn(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/sign-in' });
  const { api } = useRouteContext({ from: rootRouteId });
  const list = useQuery(personaListQuery(api));
  const headingId = useId();
  const heldId = useId();
  const held = list.data?.googleSignIn === true ? null : PERSONA_COPY.googleHeld;
  // The provider's button is the hero's, as in production, so a capture with the staging parts hidden shows the real page;
  // why it is held on staging, and the persona picker, are staging's own and marked so.
  return (
    <div className={styles.root}>
      <ProviderButton returnTo={returnTo} reason={held} reasonId={heldId} />
      <section className={styles.personas} aria-labelledby={headingId} data-staging-only="">
        {held === null ? null : (
          <p id={heldId} className={styles.intro}>
            {held}
          </p>
        )}
        <h2 id={headingId} className={styles.heading}>
          {PERSONA_COPY.heading}
        </h2>
        <p className={styles.intro}>{PERSONA_COPY.intro}</p>
        <PersonaForm mode="login" returnTo={returnTo} submitLabel={PERSONA_COPY.signIn} />
      </section>
    </div>
  );
}
