// Staging's persona sign-in on SCR-01 (08 §A4.1a, WI-LL-55): the picker under the provider's button, and the persona
// step-up form. Only staging's build has this chunk: ./staging.ts imports it inside the mode's branch, and each root
// element here carries `data-staging-only`, which production's build must not contain (test 4c).
import {
  NO_ACCESS_PATH,
  PERSONA_ENDPOINTS,
  PERSONA_TEAMS,
  type Persona,
  PersonaRefusal,
  type PersonaSignInMode,
  type PersonaTeam,
  type SignInOutcome,
} from '@pms/contracts/api';
import { Button, Icon, OutcomePage, Select, SelectItem, SelectSection, TextField, announce } from '@pms/ui';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { rootRouteId, useNavigate, useRouteContext, useSearch } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ApiError, newIdempotencyKey, type ApiClient } from '../../apiClient.ts';
import { NotFoundPage } from '../../routing/outcomes.tsx';
import { type RouterContext, SITE_HOME } from '../../routing/shell.tsx';
import { IDENTITY_PROVIDER, OUTCOME_PAGES, SIGNING_IN, SIGN_IN_PAGE, STEP_UP_TITLE } from './copy.ts';
import { SignInFrame } from './frame.tsx';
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
  wrongCode: "That access code isn't right. Check it and try again.",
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

/** A field's error, found before the call (inline, D97), or the server's answer (`field: null`, the reserved line). */
type Problem = { field: 'persona' | 'code' | null; text: string };

/** The picker's titled groups: the seed's areas in order, each with its personas, and none left empty. */
interface PersonaGroup {
  id: PersonaTeam;
  title: string;
  personas: Persona[];
}

// The kit's components take a class as a string; to TypeScript a CSS Module's class may be undefined.
const FIELD_CLASS = styles.field ?? '';
const ICON_CLASS = styles.icon ?? '';

function groupsOf(personas: readonly Persona[]): PersonaGroup[] {
  return PERSONA_TEAMS.map((team) => ({
    id: team,
    title: TEAM_LABELS[team],
    personas: personas.filter((persona) => persona.team === team),
  })).filter((group) => group.personas.length > 0);
}

interface PersonaFormProps {
  mode: PersonaSignInMode;
  /** Step-up: the session's persona, with no choice (08 §A4.1a). */
  persona?: string;
  returnTo: string | undefined;
  submitLabel: string;
}

/**
 * The persona and the access code, then API-164. The code field takes paste and password managers (WCAG 3.3.8).
 * A missing persona or code is that field's error, shown inline in the submit's frame, and focus goes to the field,
 * which reads it (D97). What only the server knows, a wrong code included, goes on the reserved line after the button:
 * the form's last line, so nothing moves when it fills (D97, LS-9). A message focus doesn't reach is announced. On a
 * 204 the page loads afresh where sign-in was going, as after the provider's callback.
 */
function PersonaForm({ mode, persona, returnTo, submitLabel }: PersonaFormProps): ReactNode {
  const { api, system } = useRouteContext({ from: rootRouteId });
  const navigate = useNavigate();
  const list = useQuery(personaListQuery(api));
  const groups = useMemo(() => groupsOf(list.data?.items ?? []), [list.data]);
  const [key, setKey] = useState(persona ?? '');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const codeField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!problem) return;
    const field =
      problem.field === 'persona'
        ? form.current?.querySelector<HTMLElement>('[data-component="select"] button')
        : problem.field === 'code'
          ? codeField.current
          : null;
    if (field && document.activeElement !== field) field.focus(); // the field's name and its error are read
    else announce(problem.text); // Enter in the field, or the server's answer: focus stays where it is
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

  const errorOf = (field: 'persona' | 'code') => (problem?.field === field ? { errorMessage: problem.text } : {});
  // the reserved line: the server's answer, or why the list didn't load, which the first paint already has
  const message = problem ? (problem.field === null ? problem.text : null) : list.isError ? listMessage(list.error) : null;
  return (
    <form ref={form} className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
      {persona === undefined ? (
        <Select<PersonaGroup>
          className={FIELD_CLASS}
          label={PERSONA_COPY.persona}
          placeholder={PERSONA_COPY.choose}
          items={groups}
          value={key || null}
          onChange={(value) => setKey(value === null ? '' : String(value))}
          {...errorOf('persona')}
        >
          {(group) => (
            <SelectSection<Persona> id={group.id} title={group.title} items={group.personas}>
              {(item) => <SelectItem id={item.key}>{item.label}</SelectItem>}
            </SelectSection>
          )}
        </Select>
      ) : null}
      <TextField
        ref={codeField}
        className={FIELD_CLASS}
        label={PERSONA_COPY.accessCode}
        type="password"
        name="accessCode"
        autoComplete="current-password"
        value={code}
        onChange={setCode}
        {...errorOf('code')}
      />
      <Button type="submit" isPending={pending} pendingLabel={SIGNING_IN}>
        {submitLabel}
      </Button>
      <p className={styles.message} data-part="form-message">
        {message ? (
          <>
            <Icon name="error" size="sm" className={ICON_CLASS} />
            <span>{message}</span>
          </>
        ) : null}
      </p>
    </form>
  );
}

/**
 * Staging's SCR-01 actions (08 §A4.1a): the provider's button, held with its reason until API-163 reports staging's
 * OAuth client, then the persona picker. The route's loader has fetched the list, so this paints once. A list that
 * didn't load holds the button too: without the provider, /auth/login answers an error page, not a sign-in.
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
