// The persona sign-in's state and its call (API-164): the chosen persona and code, what is wrong, and what a submit does.
// Presentation is ./PersonaForm.tsx.
import type { PersonaSignInMode } from '@pms/contracts/api';
import { NO_ACCESS_PATH } from '@pms/contracts/api';
import { rootRouteId, useNavigate, useRouteContext } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { ApiError, newIdempotencyKey } from '../../../apiClient.ts';
import { SITE_HOME } from '../../../routing/shell.tsx';
import { browser } from '../useSignIn.ts';
import { PERSONA_MESSAGES } from './copy.ts';
import { type Problem, outcomeOf } from './model.ts';
import { signInAsPersona } from './queries.ts';

export interface PersonaSignInOptions {
  mode: PersonaSignInMode;
  /** Step-up: the session's persona, with no choice (08 §A4.1a). */
  persona: string | undefined;
  returnTo: string | undefined;
}

/**
 * A missing persona or code is that field's problem, found before any call. What only the server knows, a wrong code
 * included, is the form's own (`field: null`). On a 204 the page loads afresh where sign-in was going, as after the
 * provider's callback, and the button stays busy until the browser leaves.
 */
export function usePersonaSignIn({ mode, persona, returnTo }: PersonaSignInOptions) {
  const { api, system } = useRouteContext({ from: rootRouteId });
  const navigate = useNavigate();
  const [key, setKey] = useState(persona ?? '');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const fail = (field: Problem['field'], text: string) => setProblem({ field, text }); // a new problem each time

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!key) return fail('persona', PERSONA_MESSAGES.choosePersona);
    if (!code) return fail('code', PERSONA_MESSAGES.enterCode);
    setProblem(null);
    setPending(true);
    try {
      await signInAsPersona(api, { key, accessCode: code, mode, returnTo }, newIdempotencyKey());
      browser.assign(returnTo ?? SITE_HOME); // busy until the browser leaves
    } catch (error) {
      setPending(false);
      const outcome = outcomeOf(error);
      if (outcome) return void navigate({ to: NO_ACCESS_PATH, search: { reason: outcome } });
      if (!(error instanceof ApiError)) return fail(null, PERSONA_MESSAGES.failed);
      // A 401 here is a wrong code (§A4.1a step 2): this form's to say, not the session flow's.
      if (error.kind === 'unauthenticated' || error.kind === 'session-ended') system.clearSession();
      if (error.kind === 'unauthenticated') return fail(null, PERSONA_MESSAGES.wrongCode);
      if (error.kind === 'unreachable') return; // the notice bar says so, with its Try again
      fail(null, error.code === 'RATE_LIMITED' ? PERSONA_MESSAGES.tooMany : PERSONA_MESSAGES.failed);
    }
  };

  return { key, setKey, code, setCode, pending, problem, submit };
}
