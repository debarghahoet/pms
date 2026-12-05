// Staging's persona sign-in on SCR-01 (08 §A4.1a, WI-LL-55): the picker under the provider's button, and the persona
// step-up form. Only staging's build has this chunk: ./staging.ts imports it inside the mode's branch, and each root
// element here carries `data-staging-only`, which production's build must not contain (test 4c).
// TODO(AG-09 CMP-03, CMP-07, CMP-20): TextField, Select and Field replace the native controls once they merge.
import {
  NO_ACCESS_PATH,
  PERSONA_ENDPOINTS,
  PERSONA_TEAMS,
  PersonaRefusal,
  type PersonaSignInMode,
  type PersonaTeam,
  type SignInOutcome,
} from '@pms/contracts/api';
import { Button, OutcomePage, announce } from '@pms/ui';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { rootRouteId, useNavigate, useRouteContext, useSearch } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ApiError, newIdempotencyKey, type ApiClient } from '../../apiClient.ts';
import { NotFoundPage } from '../../routing/outcomes.tsx';
import { HOME, type RouterContext } from '../../routing/shell.tsx';
import { IDENTITY_PROVIDER, OUTCOME_PAGES, SIGNING_IN, SIGN_IN_PAGE, STEP_UP_TITLE } from './copy.ts';
import styles from './personas.module.css';
import { SignInButton, browser } from './signIn.tsx';

/** The seed's areas, as the picker's groups (08 §A4.1a, "The personas"). */
export const TEAM_LABELS = {
  tech: 'Tech',
  product: 'Product',
  marketing: 'Marketing',
  hr_and_admin: 'HR and administration',
  edge_cases: 'Edge cases',
} as const satisfies Record<PersonaTeam, string>;

/** *(proposal: the text)* 08 §A4.1a gives only the held button's reason. */
export const PERSONA_COPY = {
  googleHeld: `${IDENTITY_PROVIDER} sign-in isn't set up on staging yet`,
  heading: 'Sign in as a persona',
  intro: "For the build team: a persona is a person in the seed, with that person's roles. Each sign-in needs the access code.",
  persona: 'Persona',
  choose: 'Choose a persona',
  accessCode: 'Access code',
  signIn: 'Sign in as this persona',
  stepUpBody: (persona: string) => `Enter the access code to carry on as ${persona}.`,
  confirm: 'Confirm',
} as const;

export const PERSONA_MESSAGES = {
  choosePersona: 'Choose a persona.',
  enterCode: 'Enter the access code.',
  wrongCode: "That access code isn't right.",
  tooMany: OUTCOME_PAGES.too_many_attempts.body,
  failed: "Sign-in didn't finish. Try again.",
  listFailed: "The personas couldn't load. Reload the page to try again.",
  notHere: "Persona sign-in isn't set up on this deployment.",
} as const;

/** API-163, once per page: the list and the provider's state don't change while the page is open. */
export function personaListQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['personas'],
    queryFn: async ({ signal }) => (await api.request(PERSONA_ENDPOINTS['API-163'], { signal })).data,
    staleTime: Infinity,
    retryOnMount: false, // a failure the loader met is said once, not fetched again behind the person's back
  });
}

/** The loader's part (./staging.ts): the list, before the first paint. `prefetchQuery` keeps a failure in the query. */
export function preparePersonas({ api, queryClient }: Pick<RouterContext, 'api' | 'queryClient'>): Promise<void> {
  return queryClient.prefetchQuery(personaListQuery(api));
}

/** Answers that send the person to an outcome page: the eligibility refusals, a pause and a lock (08 §A4.1a step 3). */
function outcomeOf(error: unknown): SignInOutcome | null {
  if (!(error instanceof ApiError)) return null;
  if (error.kind === 'paused') return 'paused';
  if (error.kind === 'maintenance') return 'locked';
  const refusal = error.code === 'FORBIDDEN' ? PersonaRefusal.safeParse(error.details) : null;
  return refusal?.success ? refusal.data.outcome : null;
}

function listMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'RATE_LIMITED') return PERSONA_MESSAGES.tooMany;
  if (error instanceof ApiError && error.code === 'NOT_FOUND') return PERSONA_MESSAGES.notHere; // guards 1 and 2
  return PERSONA_MESSAGES.listFailed;
}

type Problem = { field: 'persona' | 'code' | null; text: string };

interface PersonaFormProps {
  mode: PersonaSignInMode;
  /** Step-up: the session's persona, with no choice (08 §A4.1a). */
  persona?: string;
  returnTo: string | undefined;
  submitLabel: string;
}

/**
 * The persona and the access code, then API-164. The code field takes paste and password managers (WCAG 3.3.8). Every
 * message is announced, since Enter in the code field leaves focus where it is; one about a field also becomes that
 * field's description, and focus goes there, after the commit that marks it. The message sits last, so it moves
 * nothing when it appears. On a 204 the page loads afresh where sign-in was going, as after the provider's callback.
 */
function PersonaForm({ mode, persona, returnTo, submitLabel }: PersonaFormProps): ReactNode {
  const { api, system } = useRouteContext({ from: rootRouteId });
  const navigate = useNavigate();
  const list = useQuery(personaListQuery(api));
  const [key, setKey] = useState(persona ?? '');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const ids = { persona: useId(), code: useId(), message: useId() };
  const personaField = useRef<HTMLSelectElement>(null);
  const codeField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!problem) return;
    const field = problem.field === 'persona' ? personaField.current : problem.field === 'code' ? codeField.current : null;
    if (field && document.activeElement !== field) field.focus();
    announce(problem.text);
  }, [problem]);

  const fail = (field: Problem['field'], text: string) => setProblem({ field, text }); // a new problem each time

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!key) return fail('persona', PERSONA_MESSAGES.choosePersona);
    if (!code) return fail('code', PERSONA_MESSAGES.enterCode);
    setProblem(null);
    setPending(true);
    try {
      await api.request(PERSONA_ENDPOINTS['API-164'], {
        body: { key, accessCode: code, mode, returnTo },
        idempotencyKey: newIdempotencyKey(),
      });
      browser.assign(returnTo ?? HOME); // busy until the browser leaves
    } catch (error) {
      setPending(false);
      const outcome = outcomeOf(error);
      if (outcome) return void navigate({ to: NO_ACCESS_PATH, search: { reason: outcome } });
      if (!(error instanceof ApiError)) return fail(null, PERSONA_MESSAGES.failed);
      // A 401 here is a wrong code (§A4.1a step 2): this form's to say, not the session flow's.
      if (error.kind === 'unauthenticated' || error.kind === 'session-ended') system.clearSession();
      if (error.kind === 'unauthenticated') return fail('code', PERSONA_MESSAGES.wrongCode);
      if (error.kind === 'unreachable') return; // the notice bar says so, with its Try again
      fail(null, error.code === 'RATE_LIMITED' ? PERSONA_MESSAGES.tooMany : PERSONA_MESSAGES.failed);
    }
  };

  const message = problem?.text ?? (list.isError ? listMessage(list.error) : null);
  const describe = (field: Problem['field']) =>
    problem?.field === field ? { 'aria-invalid': true, 'aria-describedby': ids.message } : {};
  const items = list.data?.items ?? [];
  return (
    <form className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
      {persona === undefined ? (
        <div className={styles.field}>
          <label className={styles.label} htmlFor={ids.persona}>
            {PERSONA_COPY.persona}
          </label>
          <select
            ref={personaField}
            id={ids.persona}
            className={styles.control}
            value={key}
            onChange={(event) => setKey(event.target.value)}
            {...describe('persona')}
          >
            <option value="">{PERSONA_COPY.choose}</option>
            {PERSONA_TEAMS.map((team) => {
              const members = items.filter((item) => item.team === team);
              return members.length > 0 ? (
                <optgroup key={team} label={TEAM_LABELS[team]}>
                  {members.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </div>
      ) : null}
      <div className={styles.field}>
        <label className={styles.label} htmlFor={ids.code}>
          {PERSONA_COPY.accessCode}
        </label>
        <input
          ref={codeField}
          id={ids.code}
          className={styles.control}
          type="password"
          name="accessCode"
          autoComplete="current-password"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          {...describe('code')}
        />
      </div>
      <Button type="submit" isPending={pending} pendingLabel={SIGNING_IN}>
        {submitLabel}
      </Button>
      <p id={ids.message} className={styles.message}>
        {message}
      </p>
    </form>
  );
}

/**
 * Staging's SCR-01 actions (08 §A4.1a): the provider's button, held with its reason until API-163 reports staging's
 * OAuth client, then the persona picker. The route's loader has fetched the list, so this paints once.
 */
export function StagingSignIn(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/sign-in' });
  const { api } = useRouteContext({ from: rootRouteId });
  const list = useQuery(personaListQuery(api));
  const reasonId = useId();
  const headingId = useId();
  const held = list.data?.googleSignIn !== true;
  return (
    <div className={styles.root} data-staging-only="">
      <div className={styles.provider}>
        <SignInButton returnTo={returnTo} disabledReasonId={held ? reasonId : undefined}>
          {SIGN_IN_PAGE.action}
        </SignInButton>
        {held ? (
          <p id={reasonId} className={styles.reason}>
            {PERSONA_COPY.googleHeld}
          </p>
        ) : null}
      </div>
      <section className={styles.personas} aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.heading}>
          {PERSONA_COPY.heading}
        </h2>
        <p>{PERSONA_COPY.intro}</p>
        <PersonaForm mode="login" returnTo={returnTo} submitLabel={PERSONA_COPY.signIn} />
      </section>
    </div>
  );
}

/** `/sign-in/step-up?persona=&return=`: the session's persona, no choice, and the access code (08 §A4.1a). */
export function PersonaStepUpPage(): ReactNode {
  const { persona, return: returnTo } = useSearch({ from: '/public/sign-in/step-up' });
  const { api } = useRouteContext({ from: rootRouteId });
  const list = useQuery(personaListQuery(api));
  if (persona === undefined) return <NotFoundPage />;
  const label = list.data?.items.find((item) => item.key === persona)?.label ?? persona;
  return (
    <div data-staging-only="">
      <OutcomePage
        title={STEP_UP_TITLE}
        actions={<PersonaForm mode="step_up" persona={persona} returnTo={returnTo} submitLabel={PERSONA_COPY.confirm} />}
      >
        {PERSONA_COPY.stepUpBody(label)}
      </OutcomePage>
    </div>
  );
}
