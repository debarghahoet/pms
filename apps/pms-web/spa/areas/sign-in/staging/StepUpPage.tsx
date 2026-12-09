// `/sign-in/step-up?persona=&return=`: the session's persona, no choice, and the access code (08 §A4.1a).
import { OutcomePage } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { rootRouteId, useRouteContext, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { NotFoundPage } from '../../../routing/outcomes.tsx';
import { STEP_UP_TITLE } from '../copy.ts';
import { SignInFrame } from '../frame.tsx';
import { PERSONA_COPY } from './copy.ts';
import { PersonaForm } from './PersonaForm.tsx';
import { personaListQuery } from './queries.ts';

export function PersonaStepUpPage(): ReactNode {
  const { persona, return: returnTo } = useSearch({ from: '/public/sign-in/step-up' });
  const { api } = useRouteContext({ from: rootRouteId });
  const list = useQuery(personaListQuery(api));
  if (persona === undefined) return <NotFoundPage />;
  const label = list.data?.items.find((item) => item.key === persona)?.label ?? persona;
  return (
    <div data-staging-only="">
      <SignInFrame>
        <OutcomePage
          title={STEP_UP_TITLE}
          actions={<PersonaForm mode="step_up" persona={persona} returnTo={returnTo} submitLabel={PERSONA_COPY.confirm} />}
        >
          {PERSONA_COPY.stepUpBody(label)}
        </OutcomePage>
      </SignInFrame>
    </div>
  );
}
