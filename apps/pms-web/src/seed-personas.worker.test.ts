// WI-LL-55 against AG-02's seed (08 §A2 "Personas", §A4.1a): the deployed build's directory is the seed's list, and
// each persona signs in as the seeded person with its employee number, or sees the outcome its edge case is for. The
// seed and its people are synthetic; the access code is made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, PersonaList, PersonaRefusal, Session } from '@pms/contracts/api';
import { PERSONAS } from '../../../db/seed/personas.ts';
import { seedTestDatabase } from '../../../db/seed/testkit.ts';
import { createApp } from './app';
import { cookieOf, randomSecret, spa, testEnv } from './test-fixtures';

const code = randomSecret();
const e = testEnv(env.DB, { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code });
/** No deps given: `defaultDeps()`, as src/index.ts deploys it. */
const app = createApp(e);

beforeAll(async () => {
  await seedTestDatabase(env.DB);
});

/** The edge cases that exist to show an outcome page. Every other persona signs in, on_notice too (AZ-11: until the exit date). */
const REFUSED: Readonly<Record<string, 'pre_joining' | 'no_access'>> = { pre_joiner: 'pre_joining', exited: 'no_access' };

function signIn(key: string) {
  const init = {
    method: 'POST',
    headers: { ...spa(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, accessCode: code, mode: 'login' }),
  };
  return app.request('https://pms.test/auth/persona', init, e);
}

describe("the seed's personas", () => {
  it("lists each one in the seed's order, without its employee number", async () => {
    const body = PersonaList.parse(await (await app.request('https://pms.test/auth/personas', { headers: spa() }, e)).json());
    expect(body.items).toEqual(PERSONAS.map(({ key, label, team, roles }) => ({ key, label, team, roles })));
    expect(JSON.stringify(body)).not.toContain('SYN-');
  });

  it.each(PERSONAS.map((p) => [p.key, p] as const))('%s signs in as its seeded person, or sees its outcome', async (key, persona) => {
    const res = await signIn(key);
    const refusal = REFUSED[key];
    if (refusal !== undefined) {
      expect(res.status).toBe(403);
      expect(PersonaRefusal.parse(ApiErrorBody.parse(await res.json()).error.details)).toEqual({ outcome: refusal });
      return;
    }
    expect(res.status).toBe(204);
    const person = await env.DB.prepare('SELECT id FROM person WHERE employee_number = ?1').bind(persona.employeeNumber).first<{ id: string }>();
    const session = Session.parse(await (await app.request('https://pms.test/api/v1/session', { headers: spa(cookieOf(res)) }, e)).json());
    expect(session.via).toBe('persona');
    expect(session.person.id).toBe(person?.id);
    // The picker's roles are the person's granted roles; HR admins and System admins get 15 minutes idle (AZ-14).
    expect(session.roles.map((r) => r.role).sort()).toEqual([...persona.roles].sort());
    const privileged = persona.roles.some((r) => r === 'hr_admin' || r === 'system_admin');
    expect(session.idleLimitSeconds).toBe(privileged ? 900 : 1800);
  });
});
