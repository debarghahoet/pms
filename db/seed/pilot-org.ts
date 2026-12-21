// The pilot's org tree demo (pilot branch only), part of the pilot layer (pilot.ts): pods with heads and members, department positions,
// some people in them, one person per department whose manager is not their pod's head (the tree flags it), and that person's manager set
// by hand (the one manual override, with Keka's value, so Reset to Keka has something to apply). Tech and Product get two new pods each;
// Marketing's three pods are the base seed's, and get their heads here. Members are the head's own reports in the base seed, so every
// line already matches its pod's head except the one flagged; nothing here moves a reporting line. Fixed ids and a fixed date (not the
// as-of day), so a second run, at any as-of, writes nothing. Synthetic people only, by role label.
//
// On a database the app has changed, a reload without [wipe pilot] is only partly safe: the inserts are guarded by key, so a row the app
// deleted would come back. The two rows a deploy used to bring back wrongly carry a further condition (the manager override only while the
// person is still off their Keka manager; a position only while the person has none in that department and is still in it). Anything else
// the app deleted (a pod's membership removed the same day, say) comes back: reload demo data with [wipe pilot] too.
import { seedId } from './ids.ts';
import type { Org } from './org.ts';
import { emailOf, type DeptKey } from './roster.ts';
import { ist, parseIsoDate } from './time.ts';
import type { SeedWriter } from './writer.ts';

/** When HR set the tree up: after go-live, before the earliest as-of day. */
export const ORG_TREE_ON = '2026-09-15';

interface PodPlan {
  readonly dept: DeptKey;
  /** A new pod's key, or a base seed pod (Marketing's `a`, `b`, `c`). */
  readonly pod: { readonly key: string; readonly name: string } | { readonly base: 'a' | 'b' | 'c' };
  readonly head: string;
  /** The head and all of the head's own reports in the base seed (the tree shows a head's reports in their pod); a base pod has them already. */
  readonly members: readonly string[];
}

const range = (prefix: string, from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(2, '0')}`);

export const ORG_PODS: readonly PodPlan[] = [
  { dept: 'tech', pod: { key: 'tech-platform', name: 'Platform' }, head: 'tech.manager.a', members: ['tech.manager.a', ...range('tech.engineer.', 1, 7), 'tech.sysadmin'] },
  { dept: 'tech', pod: { key: 'tech-payments', name: 'Payments' }, head: 'tech.manager.b', members: ['tech.manager.b', ...range('tech.engineer.', 8, 12), 'tech.intern.01'] },
  { dept: 'product', pod: { key: 'product-growth', name: 'Growth' }, head: 'product.manager.a', members: ['product.manager.a', ...range('product.member.', 1, 4), 'product.intern.01'] },
  { dept: 'product', pod: { key: 'product-core', name: 'Core Experience' }, head: 'product.manager.b', members: ['product.manager.b', ...range('product.member.', 5, 7), 'product.support.02'] },
  { dept: 'marketing', pod: { base: 'a' }, head: 'pod.manager.a', members: [] },
  { dept: 'marketing', pod: { base: 'b' }, head: 'pod.manager.b', members: [] },
  { dept: 'marketing', pod: { base: 'c' }, head: 'pod.manager.c', members: [] },
];

/**
 * One person per department in a pod whose head is not their manager: their manager was set by hand (the override), and Keka names the
 * pod's head (`kekaManager`), so Reset to Keka moves them to the head and clears the flag.
 */
export const ORG_MISMATCHES: readonly { dept: DeptKey; person: string; podIndex: number; kekaManager: string; reason: string }[] = [
  { dept: 'tech', person: 'tech.engineer.13', podIndex: 1, kekaManager: 'tech.manager.b', reason: 'Stays with Tech Manager C until the payments migration ships' },
  { dept: 'product', person: 'product.support.01', podIndex: 2, kekaManager: 'product.manager.a', reason: 'Reports to Product Manager B while the support tooling moves' },
  { dept: 'marketing', person: 'marketing.content.01', podIndex: 4, kekaManager: 'pod.manager.a', reason: 'Writes for Pod A; stays with the content lead for reviews' },
];

/** Each department's positions, most senior first (tier 1), and who holds them. */
export const ORG_POSITIONS: readonly { dept: DeptKey; name: string; tier: number; holders: readonly string[] }[] = [
  { dept: 'tech', name: 'Engineering Manager', tier: 1, holders: ['tech.manager.a', 'tech.manager.b'] },
  { dept: 'tech', name: 'Senior Engineer', tier: 2, holders: ['tech.engineer.03', 'tech.engineer.06', 'tech.engineer.09'] },
  { dept: 'tech', name: 'Engineer', tier: 3, holders: ['tech.engineer.01', 'tech.engineer.02', 'tech.engineer.07', 'tech.engineer.08'] },
  { dept: 'product', name: 'Group Product Manager', tier: 1, holders: ['product.manager.a', 'product.manager.b'] },
  { dept: 'product', name: 'Product Manager', tier: 2, holders: ['product.member.01', 'product.member.04', 'product.member.06'] },
  { dept: 'product', name: 'Associate PM', tier: 3, holders: ['product.intern.01'] },
  { dept: 'marketing', name: 'Pod Lead', tier: 1, holders: ['pod.manager.a', 'pod.manager.b', 'pod.manager.c'] },
  { dept: 'marketing', name: 'Media Buyer', tier: 2, holders: ['pod.a.member.01', 'pod.a.member.03', 'pod.b.member.01'] },
  { dept: 'marketing', name: 'Ad Creator', tier: 2, holders: ['pod.a.member.02', 'pod.b.member.02'] },
];

const literalOf = (value: string): string => `'${value.replaceAll("'", "''")}'`;

const podIdOf = (org: Org, plan: PodPlan): string => ('base' in plan.pod ? org.podId[plan.pod.base] : seedId('org_unit', 'pod', plan.pod.key));

export function writeOrgTree(w: SeedWriter, org: Org): void {
  const on = parseIsoDate(ORG_TREE_ON);
  const made = ist(on, 10, 0);
  const hr = org.id('people.hr.admin.a');
  const podOfPerson = new Map<string, string>();
  /** A Marketing person's pod in the base seed (the roster's `pod`), or none. */
  const baseUnit = (key: string): string | null => {
    const pod = org.get(key).spec.pod;
    return pod === undefined ? null : org.podId[pod];
  };

  for (const plan of ORG_PODS) {
    const unit = podIdOf(org, plan);
    if (!('base' in plan.pod)) {
      w.insert('org_unit', { id: unit, kind: 'pod', name: plan.pod.name, parent_id: org.deptId[plan.dept], hr_system_id: null, source: 'app', created_at: made, updated_at: made }, 'content');
    }
    w.insert('org_unit_head', { id: seedId('org_unit_head', 'pilot', unit), org_unit_id: unit, head_person_id: org.id(plan.head), valid_from: ORG_TREE_ON, valid_to: null, source: 'hr', created_at: made }, 'content');
    for (const key of plan.members) {
      podOfPerson.set(key, unit);
      w.insert(
        'person_org_unit',
        { id: seedId('person_org_unit', 'pilot', key, 'pod'), person_id: org.id(key), org_unit_id: unit, kind: 'pod', valid_from: ORG_TREE_ON, valid_to: null, source: 'app', import_batch_id: null, team_change_id: null, set_by_person_id: hr, created_at: made },
        'content',
      );
    }
  }

  for (const m of ORG_MISMATCHES) {
    const plan = ORG_PODS[m.podIndex];
    if (plan === undefined || plan.dept !== m.dept) throw new Error(`seed: no ${m.dept} pod at ${m.podIndex}`);
    const unit = podIdOf(org, plan);
    podOfPerson.set(m.person, unit);
    w.insert(
      'person_org_unit',
      { id: seedId('person_org_unit', 'pilot', m.person, 'pod'), person_id: org.id(m.person), org_unit_id: unit, kind: 'pod', valid_from: ORG_TREE_ON, valid_to: null, source: 'app', import_batch_id: null, team_change_id: null, set_by_person_id: hr, created_at: made },
      'content',
    );
    // R6: on a database the app has changed, only while the person is still off their Keka manager (Reset to Keka deletes the row for good)
    w.insert(
      'pilot_org_override',
      { person_id: org.id(m.person), field: 'manager', set_by: hr, set_at: made, reason: m.reason, keka_value: emailOf(m.kekaManager), created_at: made, updated_at: made },
      'content',
      `NOT EXISTS (SELECT 1 FROM reporting_line rl JOIN person km ON km.id = rl.manager_person_id
                   WHERE rl.person_id = ${literalOf(org.id(m.person))} AND rl.kind = 'primary' AND rl.voided_at IS NULL AND rl.valid_to IS NULL
                     AND km.work_email = ${literalOf(emailOf(m.kekaManager))})`,
    );
  }

  for (const p of ORG_POSITIONS) {
    const id = seedId('pilot_position', p.dept, p.name);
    w.insert('pilot_position', { id, department_id: org.deptId[p.dept], name: p.name, tier: p.tier, description: null, metadata_json: '{}', archived: 0, created_at: made, updated_at: made }, 'content');
    for (const key of p.holders) {
      w.insert(
        'pilot_position_assignment',
        {
          id: seedId('pilot_position_assignment', key, p.dept),
          person_id: org.id(key),
          department_id: org.deptId[p.dept],
          org_unit_id: podOfPerson.get(key) ?? baseUnit(key),
          position_id: id,
          source: 'app',
          is_override: 0,
          override_by: null,
          override_at: null,
          created_at: made,
          updated_at: made,
        },
        'content',
        // R6: not when the person already holds a position in the department (an admin changed it), or has left the department
        `NOT EXISTS (SELECT 1 FROM pilot_position_assignment x WHERE x.person_id = ${literalOf(org.id(key))} AND x.department_id = ${literalOf(org.deptId[p.dept])})
         AND EXISTS (SELECT 1 FROM person y WHERE y.id = ${literalOf(org.id(key))} AND y.department_id = ${literalOf(org.deptId[p.dept])})`,
      );
    }
  }
}
