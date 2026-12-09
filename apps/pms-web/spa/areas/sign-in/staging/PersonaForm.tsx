// The persona and the access code, then API-164 (what the submit does is ./usePersonaSignIn.ts). The code field takes
// paste and password managers (WCAG 3.3.8). A missing persona or code is that field's error, shown inline in the submit's
// frame, and focus goes to the field, which reads it (D97). What only the server knows goes on the reserved line after
// the button: the form's last line, so nothing moves when it fills (D97, LS-9). A message focus doesn't reach is
// announced.
import type { Persona, PersonaSignInMode } from '@pms/contracts/api';
import { Button, Icon, Select, SelectItem, SelectSection, TextField, announce } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { rootRouteId, useRouteContext } from '@tanstack/react-router';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef } from 'react';
import { SIGNING_IN } from '../copy.ts';
import { PERSONA_COPY } from './copy.ts';
import { type PersonaGroup, type Problem, groupsOf, listMessage } from './model.ts';
import { personaListQuery } from './queries.ts';
import styles from './staging.module.css';
import { usePersonaSignIn } from './usePersonaSignIn.ts';

// The kit's components take a class as a string; to TypeScript a CSS Module's class may be undefined.
const FIELD_CLASS = styles.field ?? '';
const ICON_CLASS = styles.icon ?? '';

export interface PersonaFormProps {
  mode: PersonaSignInMode;
  /** Step-up: the session's persona, with no choice (08 §A4.1a). */
  persona?: string;
  returnTo: string | undefined;
  submitLabel: string;
}

/** Moves focus to the field a new problem is about, which reads its name and its error; else the problem is announced. */
function useProblemFocus(
  problem: Problem | null,
  form: RefObject<HTMLFormElement | null>,
  codeField: RefObject<HTMLInputElement | null>,
): void {
  useEffect(() => {
    if (!problem) return;
    const field =
      problem.field === 'persona'
        ? form.current?.querySelector<HTMLElement>('[data-component="select"] button')
        : problem.field === 'code'
          ? codeField.current
          : null;
    if (field && document.activeElement !== field) field.focus();
    else announce(problem.text); // Enter in the field, or the server's answer: focus stays where it is
  }, [problem, form, codeField]);
}

export function PersonaForm({ mode, persona, returnTo, submitLabel }: PersonaFormProps): ReactNode {
  const { api } = useRouteContext({ from: rootRouteId });
  const list = useQuery(personaListQuery(api));
  const groups = useMemo(() => groupsOf(list.data?.items ?? []), [list.data]);
  const { key, setKey, code, setCode, pending, problem, submit } = usePersonaSignIn({ mode, persona, returnTo });
  const form = useRef<HTMLFormElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  useProblemFocus(problem, form, codeField);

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
