// The seed's people (08 §13.3's pilot shape; §A2): Tech 39, Marketing 35 in three pods plus the check-in group
// (D9), Product 13 with Support Automation (D12), and the five people the HR and administration loops need, in
// People Operations and Leadership. Names are role labels; employee numbers start SYN-; emails use the reserved
// domain. Pure data: who exists at go-live and whom they report to. org.ts adds what happened after.
import { rng } from './ids.ts';
import { SEED_EMAIL_DOMAIN } from './personas.ts';
import { isoDate, parseIsoDate } from './time.ts';

export type DeptKey = 'tech' | 'product' | 'marketing' | 'people' | 'leadership';
export type PodKey = 'a' | 'b' | 'c';
export type ProfileKey = 'media_buyer' | 'ad_creator' | 'pod_manager';
export type ProgrammeKey = 'tech-growth-checkins' | 'product-quarterly-review' | 'perf-marketing-weekly' | 'monthly-checkins';
export type EmploymentType = 'employee' | 'intern' | 'contract';

export interface PersonSpec {
  readonly key: string; // also the email's local part
  readonly number: string; // employee number
  readonly name: string; // display name: a role label
  readonly designation: string;
  readonly dept: DeptKey;
  readonly pod?: PodKey;
  readonly profile?: ProfileKey; // the pods' scorecard profile (PM-15, D36)
  readonly manager?: string; // the primary manager in the go-live file
  readonly type: EmploymentType;
  readonly programme?: ProgrammeKey; // the programme whose population rules include them (D24)
  readonly bootstrap?: true; // created before the first load (08 §A6 question 1 (a))
}

export const DEPARTMENTS: readonly { key: DeptKey; name: string }[] = [
  { key: 'tech', name: 'Tech' },
  { key: 'product', name: 'Product' },
  { key: 'marketing', name: 'Marketing' },
  { key: 'people', name: 'People Operations' },
  { key: 'leadership', name: 'Leadership' },
];
export const PODS: readonly { key: PodKey; name: string }[] = [
  { key: 'a', name: 'Pod A' },
  { key: 'b', name: 'Pod B' },
  { key: 'c', name: 'Pod C' },
];
export const COMPANY_NAME = 'Synthetic Company';

export const emailOf = (key: string) => `${key}@${SEED_EMAIL_DOMAIN}`;
const two = (n: number) => String(n).padStart(2, '0');

function build(): PersonSpec[] {
  const people: PersonSpec[] = [];
  const add = (p: PersonSpec) => people.push(p);

  // Leadership and People Operations: the HR and administration personas (§A4.1a)
  add({ key: 'leadership.member.a', number: 'SYN-L001', name: 'Leadership Member A', designation: 'Leadership Team Member', dept: 'leadership', type: 'employee' });
  add({ key: 'people.hr.sponsor', number: 'SYN-H001', name: 'HR Sponsor', designation: 'Head of People', dept: 'people', manager: 'leadership.member.a', type: 'employee', bootstrap: true });
  add({ key: 'people.hr.admin.a', number: 'SYN-H002', name: 'HR Admin A', designation: 'HR Admin', dept: 'people', manager: 'people.hr.sponsor', type: 'employee', bootstrap: true });
  add({ key: 'people.hr.admin.b', number: 'SYN-H003', name: 'HR Admin B', designation: 'HR Admin', dept: 'people', manager: 'people.hr.sponsor', type: 'employee' });
  add({ key: 'people.hrbp', number: 'SYN-H004', name: 'HR Business Partner', designation: 'HR Business Partner', dept: 'people', manager: 'people.hr.sponsor', type: 'employee' });

  // Tech: 39, all in Tech's monthly check-ins (D24 by department)
  const tech = (p: Omit<PersonSpec, 'dept' | 'programme'>) => add({ ...p, dept: 'tech', programme: 'tech-growth-checkins' });
  tech({ key: 'tech.head', number: 'SYN-T001', name: 'Tech Head', designation: 'Head of Tech', manager: 'leadership.member.a', type: 'employee' });
  for (const [i, m] of ['a', 'b', 'c', 'd', 'e'].entries()) {
    tech({ key: `tech.manager.${m}`, number: `SYN-T00${i + 2}`, name: `Tech Manager ${m.toUpperCase()}`, designation: 'Engineering Manager', manager: 'tech.head', type: 'employee' });
  }
  tech({ key: 'tech.sysadmin', number: 'SYN-T007', name: 'Tech System Admin', designation: 'Platform Engineer', manager: 'tech.manager.a', type: 'employee', bootstrap: true });
  for (let n = 1; n <= 30; n++) {
    // 1–7 report to A, 8–12 to B, 13–18 to C, 19–24 to D, 25–29 to E (who exits: succession). 30 is the joiner a
    // manager adds later (ROSTER below)
    if (n === 30) continue;
    const manager = n === 7 ? 'tech.manager.a' : `tech.manager.${'abcde'.charAt(Math.floor((n - 1) / 6))}`;
    tech({
      key: `tech.engineer.${two(n)}`,
      number: `SYN-T1${two(n)}`,
      name: `Tech Engineer ${two(n)}`,
      designation: n % 3 === 0 ? 'Senior Software Engineer' : 'Software Engineer',
      manager,
      type: n === 28 ? 'contract' : 'employee',
    });
  }
  tech({ key: 'tech.intern.01', number: 'SYN-T201', name: 'Tech Intern 01', designation: 'Software Engineering Intern', manager: 'tech.manager.b', type: 'intern' });
  tech({ key: 'tech.intern.02', number: 'SYN-T202', name: 'Tech Intern 02', designation: 'Software Engineering Intern', manager: 'tech.manager.c', type: 'intern' });

  // Marketing: 35. Pods (the weekly scorecard, D10) and the check-in group for roles without a profile (D9)
  add({ key: 'marketing.head', number: 'SYN-M001', name: 'Marketing Head', designation: 'Head of Marketing', dept: 'marketing', manager: 'leadership.member.a', type: 'employee', programme: 'monthly-checkins' });
  const sizes: Record<PodKey, number> = { a: 9, b: 8, c: 8 };
  for (const [i, pod] of (['a', 'b', 'c'] as const).entries()) {
    const manager = `pod.manager.${pod}`;
    add({ key: manager, number: `SYN-M00${i + 2}`, name: `Pod Manager ${pod.toUpperCase()}`, designation: 'Pod Manager', dept: 'marketing', pod, profile: 'pod_manager', manager: 'marketing.head', type: 'employee', programme: 'perf-marketing-weekly' });
    for (let n = 1; n <= sizes[pod]; n++) {
      const buyer = n % 2 === 1;
      add({
        key: `pod.${pod}.member.${two(n)}`,
        number: `SYN-M${100 + i * 20 + n}`, // Pod A 101–109, Pod B 121–128, Pod C 141–148
        name: `Pod ${pod.toUpperCase()} Member ${two(n)}`,
        designation: buyer ? 'Media Buyer' : 'Ad Creator',
        dept: 'marketing',
        pod,
        profile: buyer ? 'media_buyer' : 'ad_creator',
        manager,
        type: 'employee',
        programme: 'perf-marketing-weekly',
      });
    }
  }
  add({ key: 'marketing.intern.01', number: 'SYN-M201', name: 'Marketing Intern 01', designation: 'Ad Creator', dept: 'marketing', pod: 'c', profile: 'ad_creator', manager: 'pod.manager.c', type: 'intern', programme: 'perf-marketing-weekly' });
  add({ key: 'marketing.content.lead', number: 'SYN-M005', name: 'Marketing Content Lead', designation: 'Content Lead', dept: 'marketing', manager: 'marketing.head', type: 'employee', programme: 'monthly-checkins' });
  for (let n = 1; n <= 4; n++) {
    add({ key: `marketing.content.${two(n)}`, number: `SYN-M16${n}`, name: `Marketing Content ${two(n)}`, designation: n <= 2 ? 'Content Writer' : 'Brand Designer', dept: 'marketing', manager: 'marketing.content.lead', type: 'employee', programme: 'monthly-checkins' });
  }

  // Product: 13. Quarterly reviews and goals; Support Automation in monthly check-ins (D12)
  const product = (p: Omit<PersonSpec, 'dept'>) => add({ ...p, dept: 'product' });
  product({ key: 'product.head', number: 'SYN-P001', name: 'Product Head', designation: 'Head of Product', manager: 'leadership.member.a', type: 'employee', programme: 'product-quarterly-review' });
  for (const [i, m] of ['a', 'b'].entries()) {
    product({ key: `product.manager.${m}`, number: `SYN-P00${i + 2}`, name: `Product Manager ${m.toUpperCase()}`, designation: 'Group Product Manager', manager: 'product.head', type: 'employee', programme: 'product-quarterly-review' });
  }
  const designs = ['Product Manager', 'Product Designer', 'Product Analyst', 'Product Manager', 'Product Designer', 'Product Manager', 'Product Analyst'];
  for (let n = 1; n <= 7; n++) {
    product({ key: `product.member.${two(n)}`, number: `SYN-P1${two(n)}`, name: `Product Member ${two(n)}`, designation: designs[n - 1] ?? 'Product Manager', manager: n <= 4 ? 'product.manager.a' : 'product.manager.b', type: 'employee', programme: 'product-quarterly-review' });
  }
  for (let n = 1; n <= 2; n++) {
    product({ key: `product.support.${two(n)}`, number: `SYN-P12${n}`, name: `Product Support Automation ${two(n)}`, designation: 'Support Automation Specialist', manager: 'product.manager.b', type: 'employee', programme: 'monthly-checkins' });
  }
  product({ key: 'product.intern.01', number: 'SYN-P201', name: 'Product Intern 01', designation: 'Product Analyst', manager: 'product.manager.a', type: 'intern', programme: 'product-quarterly-review' });

  return people;
}

/** The people in the go-live file, plus Tech Engineer 30, the joiner a manager adds later (org.ts). */
export const ROSTER: readonly PersonSpec[] = (() => {
  const people = build();
  people.push({
    key: 'tech.engineer.30',
    number: 'SYN-T130',
    name: 'Tech Engineer 30',
    designation: 'Software Engineer',
    dept: 'tech',
    manager: 'tech.manager.d',
    type: 'employee',
    programme: 'tech-growth-checkins',
  });
  return people;
})();

export const PERSON: ReadonlyMap<string, PersonSpec> = new Map(ROSTER.map((p) => [p.key, p]));

export function person(key: string): PersonSpec {
  const p = PERSON.get(key);
  if (!p) throw new Error(`seed: no person ${key}`);
  return p;
}

/** The manager-added joiner: not in the go-live file. */
export const JOINER_KEY = 'tech.engineer.30';
/** The rehire (AZ-34): in the go-live file, exits, and is re-added by their manager (org.ts). */
export const REHIRE_KEY = 'tech.engineer.15';

/**
 * The joining date in the go-live file, the same on every run: leaders from 2017, interns on 4 May 2026, everyone
 * else between 2019 and April 2026. The rehire's is their first joining.
 */
export function joinedOn(p: PersonSpec): string {
  if (p.type === 'intern') return '2026-05-04';
  const leader = p.manager === undefined || p.manager === 'leadership.member.a';
  const from = parseIsoDate(leader ? '2017-01-02' : '2019-01-07');
  const to = parseIsoDate(leader ? '2020-12-31' : '2026-04-30');
  return isoDate(rng(`joined|${p.key}`).int(from, to));
}

/**
 * The people who have been added and have not signed in yet: the joiner a manager added, the interns, and one pod member. The seed's
 * personas are never among them. Everyone else signs in with their work account, so the People table reads mostly Active.
 */
export const SEED_INVITED: readonly string[] = ['tech.engineer.30', 'tech.intern.01', 'tech.intern.02', 'marketing.intern.01', 'product.intern.01', 'pod.c.member.08'];
