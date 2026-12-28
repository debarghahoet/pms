// The persona slots picked from the shape of synthetic teams (pilot-staging-pick.ts), and the deploy workflow's two seed markers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { personaEmailsJson, pickPersonas, type PickPerson } from './pilot-staging-pick.ts';

const person = (id: string, departmentName: string | null, managerId: string | null, isHead = false): PickPerson => ({ id, email: `${id}@example.test`, departmentName, managerId, isHead });
const chosen = (people: readonly PickPerson[]) => Object.fromEntries(pickPersonas(people).map((p) => [p.slot, p.person?.id ?? null]));

const TECH = [
  person('founder', null, null),
  person('top', 'Tech & Engineering', 'founder'),
  person('lead', 'Tech & Engineering', 'top'),
  person('small', 'Tech & Engineering', 'top'),
  person('a', 'Tech & Engineering', 'lead'),
  person('b', 'Tech & Engineering', 'lead'),
  person('c', 'Tech & Engineering', 'small'),
];

describe('picking personas', () => {
  it('takes the top of the tree as head, a manager with two or more reports who is not the head, and their report who has none', () => {
    expect(chosen(TECH)).toMatchObject({ tech_head: 'top', tech_manager: 'lead', tech_engineer: 'a' });
    expect(pickPersonas(TECH).find((p) => p.slot === 'tech_manager')?.reports).toBe(2);
  });

  it("prefers the department's recorded head", () => {
    expect(chosen([...TECH, person('named', 'Tech & Engineering', 'top', true)]).tech_head).toBe('named');
  });

  it('falls back to a manager with one report, then to a member under the head', () => {
    const one = [person('boss', 'Product', null), person('pm', 'Product', 'boss'), person('ic', 'Product', 'pm'), person('flat', 'Product', 'boss')];
    expect(chosen(one)).toMatchObject({ product_head: 'boss', product_reviewer: 'pm', product_member: 'ic' });
    expect(chosen([person('boss', 'Product', null), person('flat', 'Product', 'boss')])).toMatchObject({ product_reviewer: null, product_member: 'flat' });
  });

  it('leaves a slot empty when nobody has its shape, and writes only the filled ones', () => {
    const people = [person('only', 'Product', null), ...TECH];
    expect(chosen(people)).toMatchObject({ product_head: 'only', product_reviewer: null, product_member: null, marketing_head: null });
    const json = JSON.parse(personaEmailsJson(pickPersonas(people))) as Record<string, string>;
    expect(Object.keys(json).sort()).toEqual(['product_head', 'tech_engineer', 'tech_head', 'tech_manager']);
    expect(json.tech_manager).toBe('lead@example.test');
  });

  it('ends on a loop in the data', () => {
    expect(() => pickPersonas([person('x', 'Product', 'y'), person('y', 'Product', 'x')])).not.toThrow();
  });
});

describe("deploy-pilot's seed markers", () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy-pilot.yml', import.meta.url), 'utf8');
  const step = (name: string) => workflow.slice(workflow.indexOf(`- name: ${name}`), workflow.indexOf('run:', workflow.indexOf(`- name: ${name}`)));

  it('runs the seed job for either marker, and the admins marker does not read as the full one', () => {
    expect(workflow).toContain("contains(github.event.head_commit.message, '[seed pilot]') || contains(github.event.head_commit.message, '[seed pilot admins]')");
    expect('[seed pilot admins]').not.toContain('[seed pilot]');
  });

  it('seeds nothing synthetic beside the admins when that marker is there', () => {
    for (const name of ['Write the seed files, the synthetic base and the pilot layer', 'Apply the seed to pms-pilot, plain tier', 'Count what the pilot layer made']) {
      expect(step(name), name).toContain("if: ${{ !contains(github.event.head_commit.message, '[seed pilot admins]') }}");
    }
    for (const name of ['Write the seed files, the five admin personas only', 'Apply the admin seed']) {
      expect(step(name), name).toContain("if: contains(github.event.head_commit.message, '[seed pilot admins]')");
    }
    expect(workflow).toContain('--require-content --admins-only');
  });
});
