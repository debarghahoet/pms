// Synthetic HR-system export files (08 §A2 "People"; §A3 step 1): what HR uploads to the people load, locally and on
// staging. The twelve columns are §A3's; their header names and value codes are this file's proposal until
// map.ts (WI-LL-11) fixes them. Each file is built from the seed, so a test can load it against the seeded database:
// - go-live: the clean file the go-live batch loaded (its SHA-256 is that batch's file_sha256);
// - correction: today's export with more than 10% of records changed (held, D67);
// - exits: today's export with more than 5% of people exited (held, AZ-22 (a));
// - manager-loop: two people who report to each other (JOB-07's manager_loop);
// - joiner-match: today's export including the joiner a manager added, matched by work email (§A3, API-131);
// - scale-500: 500 people for the quota run (§14.7).
import { JOINER_KEY, joinedOn, type PersonSpec, ROSTER, DEPARTMENTS, emailOf, person } from './roster.ts';
import type { Org } from './org.ts';
import { isoDate, parseIsoDate } from './time.ts';
import { rng } from './ids.ts';

export const PEOPLE_FILE_HEADER = [
  'employee_number',
  'hr_system_id',
  'name',
  'work_email',
  'designation',
  'department',
  'manager_employee_number',
  'employment_type',
  'joined_on',
  'status',
  'notice_on',
  'exited_on',
] as const;

type Record12 = Readonly<Record<(typeof PEOPLE_FILE_HEADER)[number], string>>;

export interface PeopleFile {
  readonly name: string;
  readonly text: string;
  readonly rows: number;
}

const deptName = (key: string) => DEPARTMENTS.find((d) => d.key === key)?.name ?? key;

function csv(name: string, records: readonly Record12[]): PeopleFile {
  const cell = (v: string) => {
    if (/[",\r\n]/.test(v)) throw new Error(`seed: ${name}: a value needs quoting: ${v}`);
    return v;
  };
  const lines = [PEOPLE_FILE_HEADER.join(','), ...records.map((r) => PEOPLE_FILE_HEADER.map((h) => cell(r[h])).join(','))];
  return { name, text: `${lines.join('\n')}\n`, rows: records.length };
}

function goLiveRecord(s: PersonSpec): Record12 {
  return {
    employee_number: s.number,
    hr_system_id: `hrs-${s.number.toLowerCase()}`,
    name: s.name,
    work_email: emailOf(s.key),
    designation: s.designation,
    department: deptName(s.dept),
    manager_employee_number: s.manager ? person(s.manager).number : '',
    employment_type: s.type,
    joined_on: joinedOn(s),
    status: 'active',
    notice_on: '',
    exited_on: '',
  };
}

/** The clean go-live file: everyone but the joiner a manager adds later, as they were on the go-live date. */
export function goLiveFile(): PeopleFile {
  return csv('people-go-live.csv', ROSTER.filter((s) => s.key !== JOINER_KEY).map(goLiveRecord));
}

/** Today's export: the seeded people as the HR system would list them on the as-of date. */
function todayRecords(org: Org, withJoiner: boolean): Record12[] {
  return org.people
    .filter((p) => withJoiner || p.spec.key !== JOINER_KEY)
    .map((p) => {
      const manager = org.managerOn(p.spec.key, org.asOf) ?? (p.status === 'exited' ? p.spec.manager : undefined);
      return {
        ...goLiveRecord(p.spec),
        manager_employee_number: manager ? person(manager).number : '',
        joined_on: p.joinedOn,
        status: p.status,
        notice_on: p.onNoticeSince ?? '',
        exited_on: p.exitedOn ?? '',
      };
    });
}

/** Every file of §A2's "People" row, built for the seed's as-of date. */
export function peopleFiles(org: Org): PeopleFile[] {
  const today = todayRecords(org, false);
  const active = today.filter((r) => r.status === 'active' || r.status === 'on_notice');
  const pick = (key: string, count: number) => {
    const r = rng(key);
    const chosen = new Set<string>();
    const pool = active.filter((x) => x.manager_employee_number !== '' && !x.designation.startsWith('Head'));
    while (chosen.size < count) chosen.add(pool[r.int(0, pool.length - 1)]?.employee_number ?? '');
    return chosen;
  };

  // More than 10% of records changed (D67): designations of 13 of about 90 people
  const promoted = pick('file|correction', 13);
  const correction = today.map((r) => (promoted.has(r.employee_number) ? { ...r, designation: `Senior ${r.designation}` } : r));

  // More than 5% exited (AZ-22 (a)): 6 people leave on the file's date
  const leaving = pick('file|exits', 6);
  const exitOn = isoDate(org.asOf - 1);
  const exits = today.map((r) => (leaving.has(r.employee_number) ? { ...r, status: 'exited', exited_on: exitOn } : r));

  // A manager loop (JOB-07): Tech Manager A reports to one of their own reports
  const loopReport = person('tech.engineer.01').number;
  const loop = today.map((r) => (r.employee_number === person('tech.manager.a').number ? { ...r, manager_employee_number: loopReport } : r));

  // The joiner a manager added, now in the HR system with its ids: matched by work email (§A3, API-131)
  const joiner = todayRecords(org, true).map((r) => (r.work_email === emailOf(JOINER_KEY) ? { ...r, hr_system_id: `hrs-${person(JOINER_KEY).number.toLowerCase()}` } : r));

  return [
    goLiveFile(),
    csv('people-correction-over-10pct.csv', correction),
    csv('people-exits-over-5pct.csv', exits),
    csv('people-manager-loop.csv', loop),
    csv('people-joiner-match.csv', joiner),
    scaleFile(),
  ];
}

/** The 500-person shape for the quota run (§13.3, §14.7): the pilot's department mix, spans of at most 8. */
export function scaleFile(): PeopleFile {
  const mix = [
    { dept: 'Tech', count: 225, designation: 'Software Engineer' },
    { dept: 'Marketing', count: 200, designation: 'Media Buyer' },
    { dept: 'Product', count: 75, designation: 'Product Manager' },
  ];
  const records: Record12[] = [];
  const id = (i: number) => `SYN-S${String(i).padStart(4, '0')}`;
  let first = 1;
  for (const m of mix) {
    // A complete 8-ary tree per department: person i reports to person ⌊(i − 1) / 8⌋, so no span passes 8
    for (let i = 0; i < m.count; i++) {
      const me = first + i;
      const isManager = i > 0 && 8 * i + 1 < m.count;
      const manager = i === 0 ? '' : id(first + Math.floor((i - 1) / 8));
      const day = rng(`scale|${me}`).int(parseIsoDate('2019-01-07'), parseIsoDate('2026-04-30'));
      records.push({
        employee_number: id(me),
        hr_system_id: `hrs-${id(me).toLowerCase()}`,
        name: `Scale ${m.dept} ${i === 0 ? 'Head' : isManager ? 'Manager' : 'Member'} ${String(me).padStart(4, '0')}`,
        work_email: emailOf(`scale.${String(me).padStart(4, '0')}`),
        designation: i === 0 ? `Head of ${m.dept}` : isManager ? 'Manager' : m.designation,
        department: m.dept,
        manager_employee_number: manager,
        employment_type: 'employee',
        joined_on: isoDate(day),
        status: 'active',
        notice_on: '',
        exited_on: '',
      });
    }
    first += m.count;
  }
  return csv('people-scale-500.csv', records);
}

/** SHA-256 as lowercase hex (WebCrypto: Node and workerd both have it). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
